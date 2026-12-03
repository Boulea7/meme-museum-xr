# 抽象名画馆 · 黄团修复师

**Meme Museum: Blob Restorer**

一款原创的平静系空间解谜游戏：调皮的原创黄色团子吉祥物「黄团」把六幅公有领域名画
涂鸦成了 meme 现场，玩家在环形 3D 画廊中进入每一幅画的「修复台」，用三类谜题把画
复原，收集修复证书，最终点亮整座美术馆。目标平台是 **PICO Space Pro**（WebXR 一体机）；
当前仓库交付的是可在桌面与移动浏览器直接运行的 **Web 游戏核心**（原生 ES Modules +
vendored three.js r174，无打包器、无 npm 运行时依赖）。

---

## 这是什么

- **原创角色与设定**：黄团是本项目原创的黄色圆身团子（圆点眼、挤压拉伸动画、小礼帽），
  不使用任何现有卡通角色的名称或素材。
- **六幅公有领域名画**：蒙娜丽莎、星月夜、呐喊、戴珍珠耳环的少女、神奈川冲浪里、
  维纳斯的诞生。画作扫描件来自 Wikimedia Commons（PD / PD-Art），运行时再叠加程序化
  矢量「黄团涂鸦层」（`web/vandal.mjs`），修复过程就是把涂鸦碎片归位、让原画重新显现。
- **三类可玩谜题**（纯逻辑核心 + DOM 视图，均有 `node:test` 覆盖）：
  1. **找黄团（find）**：在画中找出所有被涂鸦的黄团，悬停 600 ms  dwell 环填满或点击确认。
  2. **点亮序列（sequence，星月夜）**：按编号顺序点亮画中光标记；画面有淡入路线、
     序号徽章与下一个目标的呼吸脉冲。按错只记录错误次数并免费给出提示脉冲，不扣星。
  3. **碎片拼图（tiles，呐喊等）**：把托盘里的画片拖到淡淡的影子槽位，靠近正确槽位
     自动吸附；放对后碎片从涂鸦层渐变为原画，全部完成触发光扫修复演出。
- **修复闭环**：修复电影（交叉淡化 / 涟漪 / 光扫）→ 修复证书卡（画名、作者、年份、
  星级、日期、用时）→ 证书图鉴（六格 + 全修复横幅）→ 六幅全修复的终章与
  1080×1350 分享卡。
- **完整外围**：环形 3D 画廊（three.js，PBR 材质、HDRI 环境、聚光、黄团 3D  rig 会在
  画框后探头、修复时庆祝）、标题 / HUD / 设置 / 暂停 / 地图 / 图鉴全套液态玻璃 UI、
  zh-CN（默认）与 en-US 全量双语、CC0 音频 + 合成团子音效、localStorage 存档 v1
  （含损坏备份与迁移）、响应式移动端布局与键盘无障碍协议。

## 怎么玩

### 基本流程

1. 打开页面后在标题画面点击 **开始修复**（有存档时可 **继续**）。
2. 在环形画廊中移动鼠标（或手指拖动）环视；悬停画框时出现 dwell 环，填满后进入修复台，
   也可以直接点击画框或按 `1–6` 选择六个画站。
3. 在修复台完成当前画作的谜题；顶部提示行说明本类谜题的做法，首次成功后淡出。
4. 完成后观看修复演出，在证书面板查看星级与记录；证书自动收入图鉴。
5. 六幅全部修复后进入终章，可生成 / 导出分享卡。

### 桌面键盘与鼠标

| 操作 | 按键 / 手势 |
|---|---|
| 环视画廊 | 移动鼠标（悬停）或按住拖拽 |
| 确认 / 进入画站 | 单击 / `Enter`（焦点在按钮上时触发原生点击） |
| 选择画站 | `1`–`6` |
| 吸附转向 | `←` / `→` |
| 提示（消耗星级） | `H` 或点击灯泡按钮；闲置过久也会自动提示 |
| 画廊地图 | `M` |
| 证书图鉴 | `C` |
| 切换中 / 英文 | `L` 或右上角 `EN` 按钮 |
| 暂停 / 关闭面板 | `P` 或 `Esc` |

### 谜题内键盘操作（键盘-only 可通关）

- **找黄团 / 序列灯**：`Tab` 把焦点移到标记上，`Enter` / `Space` 激活。
- **碎片拼图**：
  - `Tab` 聚焦一块碎片，`Enter` / `Space` 拾起；
  - `←` `↑` `→` `↓` 移动键盘光标（靠近正确槽位时光标高亮为可吸附）；
  - `Enter` / `Space` 放下；`Esc` 取消拾起；焦点离开碎片自动取消。
- 全局快捷键不会再拦截焦点位于按钮上的 `Space` / `Enter`，原生按钮激活始终有效。

### 星级、提示与存档

- 每幅画按提示使用情况评 1–3 星；序列按错、拼图放错只记录 `wrongAttempts` 统计，
  不扣星、不锁死。
- 进度、设置、证书与最佳成绩自动写入 `localStorage`（键 `meme-museum:v1`）；
  存档损坏时自动备份为 `meme-museum:v1:corrupt-*` 并回退到新档。
- 语言默认简体中文；可用 `?lang=en` 或 `?lang=zh` 强制指定。
- 移动端（390 px 宽度已做无头浏览器实测）使用触屏拖拽，HUD 与修复台布局自适应。

## 本地运行

只需要一个静态文件服务器（ES Modules 不能用 `file://` 直接打开）：

```sh
cd /Users/ln/Developer/Personal/meme-museum-xr
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
# 浏览器打开 http://127.0.0.1:8080/
```

或使用 npm 脚本（零 npm 依赖，脚本内部仍调用 Python）：

```sh
npm run serve
```

### 测试

纯逻辑模块（不依赖 DOM / three）使用 Node 内置测试运行器：

```sh
npm test
# 等价于：node --test test/*.test.mjs   （需要 Node.js >= 20）
```

当前 **88 个测试全部通过**，覆盖：存档 schema / 迁移 / 损坏备份、i18n 键 parity 与
zh-CN 默认、dwell 状态机、三类谜题核心（椭圆命中与 600 ms  dwell、洗牌可解性与吸附、
序列顺序与错误记录）、碎片坐标约定（板边单位 vs 格子锚点）与 `artW` 半径、程序化涂鸦
几何与画中编辑点对齐、黄团动画时钟、分享卡数据、目录 / 素材接线与音频图节点释放。

## 目录结构（节选）

```
web/
  index.html        # 外壳：标题、HUD、dock、模态、dwell 环
  style.css         # 暖色博物馆 token + 白色液态玻璃设计系统（含移动端断点）
  app.mjs           # 组合根：动作路由、渲染、存档接线、宿主桥接缝
  scene.mjs         # 环形画廊、灯光、相机、黄团探头、WebGL 上下文丢失恢复
  input.mjs         # 统一指针 + 键盘 + dwell 输入（放行按钮原生 Space/Enter）
  state.mjs         # 纯游戏状态、设置、星级、证书、save v1
  catalog.mjs       # 六画目录 + 空间 / 谜题布局数据
  i18n.mjs          # zh-CN（默认）+ en-US 字符串表
  audio.mjs         # CC0 采样 + Web Audio 合成团子音效（节点用完即断开）
  puzzle.mjs        # find / sequence / tiles 纯逻辑状态机
  vandal.mjs        # 运行时涂鸦 Canvas：PD 底图 + 矢量黄团编辑
  mascot.mjs        # 3D 黄团 rig（挤压拉伸、帽子、画框探头、庆祝）
  puzzle-stage.mjs  # 修复台外壳 + 修复电影（提交幂等、暂停冻结、安全兜底）
  reward.mjs        # 证书侧栏 + 全修复终章
  lifecycle.mjs     # 页面可见性门控
  puzzles/          # find.mjs / sequence.mjs / tiles.mjs / view-util.mjs（DOM 视图）
  vendor/           # three.js r174 ESM（MIT）；three.module.min.js 与 three.core.min.js
                    # 是拆分构建，二者必须同时存在，切勿删除 core
  art/              # 六幅 PD 画作、CC0 环境 / 模型 / 音频；CREDITS.json 台账
test/               # node:test 套件（88 个测试）
tools/              # 素材采集 / 处理 / 台账脚本（含黑边检测裁剪）
docs/               # GDD.md（设计基线）、TECH_NOTES.md、media/（QA 截图）
```

## 素材与许可

- **项目代码：MIT**，见 [LICENSE](LICENSE)（Copyright (c) 2026 Meme Museum: Blob Restorer contributors）。
- **three.js r174** 以 vendored 方式放在 `web/vendor/`，许可为 MIT，见
  [`web/vendor/LICENSE-three.txt`](web/vendor/LICENSE-three.txt)；该拆分构建的
  `three.module.min.js` 静态导入 `./three.core.min.js`，两个文件都必需。
- **六幅名画**为公有领域 / PD-Art 扫描（作者去世均超过 100 年），逐文件页核验记录在
  `tools/paintings_metadata.json`。
- **环境贴图、HDRI、GLB 模型、音频**为 CC0 / 公有领域 dedications（Poly Haven、Kenney、
  OpenGameArt、Freesound）。
- **黄团角色为项目原创**，未使用第三方角色素材。
- 完整素材台账（44 个文件，含 path / title / author / source_url / license /
  modifications / size_bytes）：[`web/art/CREDITS.json`](web/art/CREDITS.json)；
  人类可读的中英对照清单：[`ASSET_CREDITS.md`](ASSET_CREDITS.md)。
- 素材处理管线可复现：`tools/fetch_paintings.py`、`tools/process_paintings.py`
  （缩放 / sRGB 重编码 / 黑边裁剪）、`tools/build_credits.py`。

## 路线图

- **WebXR 沉浸式谜题层（下一步）**：把修复台的三类 DOM 谜题以 DOM-in-XR 合成或 XR
  原生面板方式带入沉浸式会话，接入 PICO 手柄（Trigger 确认 / 拖拽、摇杆 snap turn、
  Menu 暂停、震动）与手部追踪 pinch / 射线。当前 `#btn-xr` 仅在检测到宿主桥
  `globalThis.MemeMuseumHost` 时显示；即使浏览器报告 `navigator.xr` 支持也不再自动露出
  入口，避免进入一个无法在头显里玩谜题的 XR 画廊。
- **Android 宿主 / Vibe Lab 打包**：通过已预留的 `MemeMuseumHost.openXR(locale, saveKey)`
  桥接接缝，把本 Web 核心装入 Android 宿主并对接 Vibe Lab 分发与验收；设备 / ADB 验收
  是单独授权的步骤，不在本仓库的日常开发范围内。
- **M4 性能与稳定**：墙面大图纹理降采样与共享解码、压缩纹理、光照预算（本轮已把常驻
  17 盏灯收敛为活动画站 2 盏聚光、非活动站灯光与铭牌隐藏）、自适应分辨率、30 分钟
  自动修复浸泡测试与真机 72 fps 验收。
- **字体与引导打磨**：自托管 Noto Serif SC / 思源宋体子集 woff2（当前中文衬线走系统
  Songti / Noto 回退）；按 `docs/GDD.md` §3.2 补完整的首 60 秒引导编排；把 Chrome
  CDP 冒烟脚本沉淀为仓库内的 DOM 冒烟测试。
- **v1.1 候选**：旋转碎片难度、更多画作与 DLC、云存档 / 账号（GDD 明确 v1 不做多人、
  UGC、真人配音与云存档）。

设计与验收基线见 [`docs/GDD.md`](docs/GDD.md)，技术笔记见
[`docs/TECH_NOTES.md`](docs/TECH_NOTES.md)，历史 QA 截图见 [`docs/media/`](docs/media/)。

---

## English summary

**Meme Museum: Blob Restorer** is an original calm spatial puzzle game built as a
dependency-free ES-module web app with vendored three.js r174. The original yellow
blob mascot 黄团 has vandalised six public-domain masterpieces (Mona Lisa, Starry
Night, The Scream, Girl with a Pearl Earring, The Great Wave, Birth of Venus);
players restore each painting through three tested puzzle types — find hidden blobs
(hover-dwell or click), ordered light sequences with numbered route cues and wrong-
press hints, and shuffled drag-and-snap tile crops with a shared center-coordinate
convention and full keyboard protocol (Tab to a piece, Enter/Space to pick up,
arrows to move, Enter/Space to drop, Esc to cancel). Completing a painting plays a
restore cinematic and awards a star-rated certificate; six certificates unlock the
finale and a 1080×1350 share card. Progress persists in localStorage (schema v1 with
corrupt-save backup); zh-CN is the default language with full en-US parity
(`?lang=en` / `?lang=zh`).

Run it with `python3 -m http.server 8080 --bind 127.0.0.1 --directory web` and
open <http://127.0.0.1:8080/> (or `npm run serve`). Tests: `npm test` — 88
`node:test` suites/cases covering the DOM-free logic cores, i18n parity, save
schema and vandal-art geometry. Code is MIT ([LICENSE](LICENSE)); three.js is MIT
under `web/vendor/` (both `three.module.min.js` and `three.core.min.js` are
required); paintings are Public Domain / PD-Art scans and environment/audio assets
are CC0 — the full ledger is [`web/art/CREDITS.json`](web/art/CREDITS.json) and
[`ASSET_CREDITS.md`](ASSET_CREDITS.md).

Roadmap: (1) the immersive WebXR puzzle layer (DOM-in-XR or XR-native panels with
PICO controller/hand input; the XR button stays hidden unless the `MemeMuseumHost`
bridge exists); (2) an Android host for Vibe Lab packaging via the existing
`MemeMuseumHost.openXR(locale, saveKey)` seam; (3) texture/VRAM and lighting
passes, adaptive resolution and device soak tests; (4) a self-hosted subset Chinese
serif webfont and the full first-60-second onboarding choreography. See
[`docs/GDD.md`](docs/GDD.md) for the design baseline.
