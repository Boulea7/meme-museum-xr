# 抽象名画馆 · 黄团修复师

**Meme Museum: Blob Restorer**

一款原创的平静系空间解谜游戏：调皮的原创黄色团子吉祥物「黄团」把六幅公有领域名画
涂鸦成了 meme 现场，玩家在环形 3D 画廊中进入每一幅画的「修复台」，用三类谜题把画
复原，收集修复证书，最终点亮整座美术馆。目标平台是 **PICO Space Pro**（WebXR 一体机）；
仓库交付可在桌面与移动浏览器直接运行的 **Web 游戏核心**（原生 ES Modules +
vendored three.js r174，无打包器、无 npm 运行时依赖），并附带一个按 Vibe Lab 规则
（Gradle 8.13 / AGP 8.13.x / SDK 35·min32 / arm64-v8a / 16KB 对齐）构建的
**离线 Android Spatial 宿主**：Spatial Compose 平面面板内的 WebView 经
`WebViewAssetLoader` 以 `https://appassets.androidplatform.net/` 加载同一份 `web/`
核心，通过最小安全桥 `globalThis.MemeMuseumHost` 对接应用私有存档、系统语言与震动。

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
  zh-CN（默认）与 en-US 全量双语、CC0 音频 + 合成团子音效、存档 v1
  （含损坏备份与迁移；浏览器用 localStorage，Android 宿主经 `MemeMuseumHost` 桥写入
  应用私有 SharedPreferences）、响应式移动端布局与键盘无障碍协议。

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
| 吸附转向（仅画廊） | `←` / `→` 或 `A` / `D`；也可点击屏幕左右缘的圆形玻璃转向钮（64 px、`--hit` 触控下限、180 ms 节流；进入画站后自动隐藏，谜题内方向键归谜题键盘协议） |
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
- 进度、设置、证书与最佳成绩自动写入存档（键 `meme-museum:v1`）；
  浏览器 / `npm run serve` 下使用 `localStorage`，存档损坏时自动备份为
  `meme-museum:v1:corrupt-*` 并回退到新档。
- 在 Android 宿主中，`web/host.mjs` 特性检测到 `globalThis.MemeMuseumHost` 后改用
  桥存档（`saveGet` / `savePut`，键限 `meme-museum:` 前缀、载荷 ≤256 KiB，写入应用
  私有 SharedPreferences；清空进度走空载荷删除约定），桥缺失时自动回退 localStorage。
- 语言默认简体中文；可用 `?lang=en` 或 `?lang=zh` 强制指定；宿主桥 `getLocale()`
  提供系统语言提示（`zh* → zh-CN`、`en* → en-US`），不改变「中文首启默认」规则。
- 移动端（390 px 宽度已做无头浏览器实测）使用触屏拖拽，HUD 与修复台布局自适应。

## 本地运行

只需要一个静态文件服务器（ES Modules 不能用 `file://` 直接打开）：

```sh
# 在仓库根目录启动（ES Modules 不能用 file:// 直接打开）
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

连续 30 分钟头显浸泡的人工协议、风险→代码位置对照表与自动化浸泡结果见
[docs/SOAK_CHECKLIST.md](docs/SOAK_CHECKLIST.md)；其中
`test/soak-simulation.test.mjs` 用固定种子与假时钟在 Node 内驱动 45 个模拟分钟
（纯核心 2700 tick + 完整 app/mini-DOM 控制器约 56 虚拟分钟），断言无异常、
状态不变量、所有集合上限、存档往返相等与定时器清空，驱动墙钟 < 0.2 s。

当前 **157 个 Web 测试（156 个通过、1 个有意跳过的待办用例，0 失败）**（`node --test test/*.test.mjs`，Node ≥ 20；
数量随用例增长，以 `npm test` 输出为准），覆盖：存档 schema / 迁移 / 损坏备份、
i18n 键 parity（zh/en 各 244 键）与 zh-CN 默认、dwell 状态机、三类谜题核心（椭圆命中与 600 ms  dwell、洗牌可解性与吸附、
序列顺序与错误记录）、碎片坐标约定（板边单位 vs 格子锚点）与 `artW` 半径、程序化涂鸦
几何与画中编辑点对齐、黄团动画时钟、分享卡数据、目录 / 素材接线与音频图节点释放，
以及 `web/host.mjs` 的桥特性检测、locale 归一化、宿主存储适配器与 `hostVibrate` 钳制
（含与 `state.mjs` 存档/清档的往返集成）；本轮新增 `web/download.mjs` 的 data-URL
宿主下载协议与成功/失败回调、引导指针实测定位与第二目标跟随、语言切换后谜题计数
刷新（zh→en DOM 断言）、60 px 热区与 `--hit` / `--text-scale` 样式契约等用例；
稳定性专项新增 45 分钟确定性浸泡（`test/soak-simulation.test.mjs`，两层）、
谜题视图定时器袋清理（`test/timer-bag.test.mjs`，4 用例）与存档边界谜题数组
封顶/过滤（`test/state.test.mjs` 新增 2 用例）；商店物料轮次另增证书面板
1280×720 布局契约（`test/layout-contract.test.mjs`，5 用例）、CDP 采集 QA
真实时长 seam（`test/qa-capture-seam.test.mjs`，2 用例）与
`titleHintKey` 手柄/触屏/键鼠上下文选择（`test/i18n.test.mjs` 新增 1 用例）。
Android 侧另有 **26 个 Kotlin JVM 单测**（无 Robolectric）：
`bridge/MemeMuseumHostBridgeTest`（14 个，key 校验、128 字符边界、256 KiB 上限、
100 ms 震动上限与故障兜底）、`bridge/HapticCuePolicyTest`（脉冲时长钳制）、
`web/HostDownloadPolicyTest`（data-URL 解析、文件名消毒）、
`web/DownloadExecutorTest`（下载守护线程命名/守护属性与 shutdown 生命周期，2 个）与
`platform/ManifestPermissionTest`（断言 `VIBRATE` 已声明且无 `INTERNET`）。
Vibe Lab 自检器 `tools/test_vibelab_check.py` 自带 **44 个 Python unittest**；
`tools/test_make_icon.py` 另有 **22 个图标几何与 CLI 用例（依赖 Pillow）**，
`tools/test_store_jpeg.py` 新增 **5 个商店 JPEG 确定性转换用例（依赖 Pillow）**，
`tools/test_make_poster.py` 新增 **10 个海报排版回归用例（依赖 Pillow：宋体加载、
排/序孤字、2×2 chip 与两种海报尺寸冒烟）**。
`python3 -I -m unittest discover -s tools` 在装有 Pillow 的环境（CI 与
`store/README.md` 记载的 Pillow venv）共收集并运行 **81 个测试、全部通过**；
系统 Python 未装 Pillow 时 37 个 Pillow 用例（22 图标 + 5 JPEG + 10 海报）自动跳过，
44 个检查器用例仍全部通过。

2026-12-04 评审修复轮新增 / 扩展的 Web 用例：分享卡 contain 缩略几何与 CTA/页脚
配色（`test/share-card.test.mjs` +4）、谜题错误分支字幕接线
（`test/puzzle-subtitles.test.mjs` 新增 2）、输入转向码 repeat 过滤
（`test/input-keys.test.mjs` 新增 4）、dom-smoke 的大黄团 giggle 字幕与画廊
转向钮节流/站点守卫（`test/dom-smoke.test.mjs` +2）、引导暂停恢复不重复
p1.blobLine1（`test/guide.test.mjs` +1）、`.edge-turn` 布局契约
（`test/layout-contract.test.mjs` +1），以及 i18n 新键 required 列表与
dwell/total 插值断言。

## Android 宿主与 Vibe Lab 构建

仓库根就是 Gradle 工程根（单 Application 模块 `:app`），Web 核心是唯一 UI 源：
Gradle 的 `syncWebAssets` 任务在构建时把 `web/`（排除 `*.test.*` / source map /
`.DS_Store`）同步到 `app/build/generated/web-assets/` 并作为 assets 源合并进 APK，
git 中不保存第二份 Web 副本，云构建也不需要 Node。

- 工具链对齐 `docs/VIBELAB_RULES.md`：Gradle wrapper 8.13、AGP 8.13.2、
  `compileSdk/targetSdk = 35`、`minSdk = 32`、Java/Kotlin target 11、
  `abiFilters = arm64-v8a`、`useLegacyPackaging = false`（16 KB 页对齐）。
- 宿主为 PICO Spatial Compose `DefaultWindowContainer` 中的全屏 `WebView`，默认面板
  `1280x720 dp`（16:9），尺寸与坐姿视距依据 `docs/GDD.md` §10.1（坐姿眼高 1.50 m、
  画前固定视点 2.4 m、舒适垂直视角 -20°～+25°）；Web 内 3D 相机实现同一套几何。
- WebView 经 `androidx.webkit.WebViewAssetLoader` 以
  `https://appassets.androidplatform.net/index.html` 加载（根路径 handler 映射到
  APK assets 根）；`allowFileAccess/allowContentAccess = false`、
  `setSupportMultipleWindows(false)`、`shouldOverrideUrlLoading` 只放行该域名、
  其余导航一律拦截忽略；不申请 `INTERNET` 权限（全部资源离线）。
- JS 桥 `window.MemeMuseumHost` 仅暴露四个方法：
  `getLocale(): string`、`saveGet(key): string|null`、`savePut(key, json): boolean`
  （key 必须以 `meme-museum:` 开头且字符集受限、长度 ≤128；UTF-8 载荷 ≤256 KiB；
  空串表示删除）、`vibrate(ms)`（钳制到 0–100 ms）。桥不暴露 `openXR`，Web 侧
  `#btn-xr` 仅在检测到真正的 `openXR` 函数时才显示，当前里程碑保持隐藏。
- 震动链路：Manifest 声明普通权限 `android.permission.VIBRATE`（安装时授予、无运行时
  弹窗、不涉及数据访问；仍不申请 `INTERNET`）。生产 `HapticDriver` 优先经 PICO Spatial
  的 `LocalHandControllerHaptic` 向右手柄发送 `HandControllerHapticType.custom(level=42,
  frequency=180Hz, duration=clamp(ms,5..200))`（再经 SDK `coerceToValidRange()`），
  平台 Local 缺失或调用失败时回退到系统 `Vibrator`；时长策略在纯 Kotlin
  `HapticCuePolicy` 中并由单测覆盖，桥的 0–100 ms 钳制不变。真机手柄马达表现待头显
  验收（本任务约束不对头显执行 adb）。
- 生命周期转发：`LaunchActivity.onPause()` 先向 Web 派发
  `window.dispatchEvent(new Event('meme-background'))`，再 `WebView.onPause()` +
  `pauseTimers()`；`onResume()` 先 `onResume()` + `resumeTimers()`，再派发
  `meme-foreground`，与 `web/lifecycle.mjs` 的门控契约对应；所有 WebView 调用带
  空视图保护，并与返回键 250 ms 合并、`onDestroy` 清理共存。
- 文件动作闭环（导出存档 / 导入 JSON / 保存分享卡 PNG）：`WebChromeClient.onShowFileChooser`
  经 Activity Result 旧版 `startActivityForResult` + `FileChooserParams.parseResult`
  把 `Uri[]` 回给 Web 的 `<input type=file>`；`DownloadListener` 接收 `web/download.mjs`
  构造的 `data:` URL（内含 filename / mmtoken / base64），由 `HostDownloadListener` 在
  单线程守护执行器中经 `MediaStore.Downloads`（minSdk 32，无需存储权限）写入
  `Download/MemeMuseum/`（`IS_PENDING` 事务、失败删除并回传错误），再
  `evaluateJavascript("window.__mmDownloadResult(...)")` 回调；Web 侧只有收到
  `ok:true` 才提示成功，失败显示错误，不再出现「假保存」。data-URL 解析与文件名消毒
  由 `HostDownloadPolicy` 纯 JVM 单测覆盖。
- 返回键（Android 13+ `OnBackInvokedCallback` 与 API 32 `onBackPressed` 双路径，
  带 250 ms 合并）与菜单键（`KEYCODE_MENU` / `KEYCODE_BUTTON_START`，且只处理
  `repeatCount == 0` 的首次按下）通过
  `evaluateJavascript("window.__mmPause()")` 映射到 Web 暂停菜单：JS 返回 `true`
  表示已关闭最上层模态或打开暂停；返回 `false`（标题画面）时宿主 `finish()`。

本地构建与自检（离线；JDK 21 跑 debug + 单测，JDK 17 等价云口径跑 release）：

```sh
# Web 测试
npm test

# Android debug APK + JVM 单测（本机 JDK 21）
JAVA_HOME=$HOME/.local/share/mise/installs/java/temurin-21 \
ANDROID_HOME=$HOME/Library/Android/sdk \
  ./gradlew --offline assembleDebug testDebugUnitTest

# 云口径 release（不挂签名，产出 app-release-unsigned.apk）+ Vibe Lab 检查器
JAVA_HOME=$HOME/.local/share/mise/installs/java/temurin-17 \
ANDROID_HOME=$HOME/Library/Android/sdk \
  ./gradlew --offline assembleRelease
python3 -I tools/vibelab_check.py --apk app/build/outputs/apk/release/app-release-unsigned.apk
python3 -I -m unittest discover -s tools
```

`vibelab.yaml` 是 Vibe Lab / `pico-release-cli` 清单底稿；`tools/vibelab_check.py`
（v1.2.0，与 `vibelab_rules.json`、`test_vibelab_check.py` 成套）是纯标准库自检器
（仓库结构、工具链、包名、清单枚举/长度、物料规格与精确尺寸、APK zipalign 与
16 KB ELF 对齐、`apk_stale` 等）。`store/` 物料已全部换成本作原创素材：
`tools/make_icon.py --accent '#2E7D7B'` 从 `store/source/icon-source-1024.png`
（原创黄团矢量、alpha 边距 ≥18%）生成图标与 R1001 三层；`tools/make_poster.py`
用真实 2560×1440 玩法截图生成海报与方形图；`detail-1..7.jpg` 为七张真实玩法
截图（标题 / 画廊 / 找黄团 / 序列 / 拼图 / 证书 / 全修复终章 18/18）。提交前仍需
创作者本人核对 GitHub URL、Commit ID 与 AI 字段，并在真实 PICO 头显上做一次
手柄震动与安装验收（本任务期间用户正在使用头显，未执行任何 adb）。

## 隐私与离线

游戏全程离线：不申请 `INTERNET` 权限，无账号、无分析 / 广告 / 崩溃上报 SDK，
不收集任何个人信息。进度与设置只保存在应用私有 SharedPreferences（Android）或
`localStorage`（浏览器），`allowBackup=false`；导出 / 导入仅经用户主动选择的
JSON 文件与 `Download/MemeMuseum/` 目录。唯一的额外权限是 `VIBRATE`（本地触觉
提示，普通权限）。完整中英双语隐私政策见 [PRIVACY.md](PRIVACY.md)，应用内
「素材与许可 → 隐私政策」与设置中的入口可直接查看；清除全部进度可在设置内
两次确认完成，卸载即删除全部本地数据。联系方式仅为公开仓库的
[GitHub Issues](https://github.com/Boulea7/meme-museum-xr/issues)，仓库内不写
真实邮箱 / 姓名 / 序列号 / 内网地址。

## 目录结构（节选）

```
web/
  index.html        # 外壳：标题、HUD、dock、模态、dwell 环
  style.css         # 暖色博物馆 token + 白色液态玻璃设计系统（含移动端断点）
  app.mjs           # 组合根：动作路由、渲染、存档接线、宿主桥接缝、__mmPause
  host.mjs          # Android MemeMuseumHost 特性检测 + 宿主存储适配器 + 震动钳制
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
  reward.mjs        # 证书侧栏 + 全修复终章 + 分享卡保存
  download.mjs      # 浏览器 Blob 下载与宿主 data-URL/MediaStore 下载协议（结果回调）
  lifecycle.mjs     # 页面可见性门控（含宿主 meme-background/foreground 事件）
  puzzles/          # find.mjs / sequence.mjs / tiles.mjs / view-util.mjs（DOM 视图）
  vendor/           # three.js r174 ESM（MIT）；three.module.min.js 与 three.core.min.js
                    # 是拆分构建，二者必须同时存在，切勿删除 core
  art/              # 六幅 PD 画作、CC0 环境 / 模型 / 音频；CREDITS.json 台账
test/               # node:test 套件（157 个测试，含 45 分钟确定性浸泡 soak-simulation、
                    # timer-bag、host/download/stage-counter 契约）
app/                # Android Spatial 宿主（Kotlin + Compose）
  build.gradle.kts  #   工具链 + syncWebAssets（构建时把 web/ 同步进 assets）
  src/main/kotlin/io/github/boulea7/mememuseum/
    MemeMuseumApp.kt        # DefaultWindowContainer 面板（1280x720 dp，GDD §10）
    platform/LaunchActivity.kt   # SpatialLaunchActivity + 返回/菜单键 + 生命周期 + 文件选择器
    platform/SpatialApplication.kt
    web/MemeMuseumWebView.kt     # WebViewAssetLoader + 安全策略 + Spatial 可见性兜底 + 下载监听
    web/HostDownloadListener.kt  # MediaStore.Downloads 写入 + __mmDownloadResult 回调
    web/DownloadExecutor.kt      # 下载守护单线程执行器（面板销毁时 shutdown）
    web/HostDownloadPolicy.kt    # data-URL 解析 / 文件名消毒（纯策略，JVM 单测）
    bridge/BridgePolicy.kt       # key 前缀 / 256KiB / 100ms 纯策略（JVM 单测）
    bridge/MemeMuseumHostBridge.kt  # @JavascriptInterface 四方法
    bridge/HapticCuePolicy.kt    # 震动时长→level/frequency/duration 纯策略
    bridge/SpatialControllerHapticDriver.kt  # PICO LocalHandControllerHaptic + Vibrator 兜底
    bridge/AndroidHostServices.kt   # SharedPreferences / Vibrator / Locale
  src/test/.../            # 26 个 Kotlin JVM 单测（bridge/web/platform）
vibelab.yaml        # Vibe Lab / pico-release-cli 清单（app/version/build/spatial）
PRIVACY.md          # 中英双语隐私政策（离线 / 无 INTERNET / 仅 VIBRATE）
tools/              # 素材采集 / 处理 / 台账脚本；vibelab_check.py v1.2.0 + vibelab_rules.json
                    # + test_vibelab_check.py（44 个自测）+ test_make_icon.py（22 个，需 Pillow），
                    # discover 合计 66 个；rename_package.py / make_*
store/              # Vibe Lab 物料：原创图标 / 海报 / 方形图 + 7 张真实玩法详情截图
docs/               # GDD.md（设计基线）、TECH_NOTES.md、VIBELAB_RULES.md、
                    # SOAK_CHECKLIST.md（30 分钟头显浸泡协议 + 风险对照表 + 模拟结果）、media/（QA 截图）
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
- 完整素材台账 [`web/art/CREDITS.json`](web/art/CREDITS.json)（实测 46 条记录：
  44 个原有素材文件 + 自托管宋体子集 woff2 与 OFL 文本；每条含 path / title /
  author / source_url / license / modifications / size_bytes）；
  人类可读的中英对照清单：[`ASSET_CREDITS.md`](ASSET_CREDITS.md)。
- 素材处理管线可复现：`tools/fetch_paintings.py`、`tools/process_paintings.py`
  （缩放 / sRGB 重编码 / 黑边裁剪）、`tools/build_credits.py`。

## 路线图

- **WebXR 沉浸式谜题层（下一步）**：把修复台的三类 DOM 谜题以 DOM-in-XR 合成或 XR
  原生面板方式带入沉浸式会话，接入 PICO 手柄（Trigger 确认 / 拖拽、摇杆 snap turn、
  Menu 暂停、震动）与手部追踪 pinch / 射线。当前 `#btn-xr` 仅在检测到宿主桥提供真正的
  `openXR` 函数时才显示；现有 Android 桥只有 locale/save/haptic 四个方法，因此按钮在
  宿主内也保持隐藏；即使浏览器报告 `navigator.xr` 支持也不自动露出入口，避免进入一个
  无法在头显里玩谜题的 XR 画廊。
- **Android 宿主 / Vibe Lab 打包（本里程碑已完成）**：仓库根即单 Application Gradle
  工程，Spatial Compose 面板内 WebView 经 WebViewAssetLoader 离线加载 `web/`（构建时
  同步，无第二份副本、无构建期 Node），`MemeMuseumHost` 安全桥提供 locale / 私有存档 /
  钳制震动（生产优先 PICO `LocalHandControllerHaptic`，系统 Vibrator 兜底，已声明
  `VIBRATE`），返回与菜单键映射 `__mmPause` 并转发前后台生命周期，文件导入 / 导出 /
  分享卡保存经 WebChromeClient 与 MediaStore 真实落盘；`assembleDebug testDebugUnitTest`
  （26 个 Kotlin 测试）、`npm test`（157 个 Web 测试，含 45 模拟分钟确定性浸泡）、
  JDK21 `assembleDebug` 与 JDK17 `assembleRelease`、`tools/vibelab_check.py`
  （v1.2.0，0 WARN）均通过；`store/` 图标 / 海报 / 7 张详情图
  已全部换成本作原创素材与真实截图，`PRIVACY.md` 与应用内隐私入口齐备。剩余的真机 / ADB
  验收（用户正在使用头显，本任务不执行任何 adb；含按 [docs/SOAK_CHECKLIST.md](docs/SOAK_CHECKLIST.md)
  执行的 30 分钟头显浸泡、手柄马达与安装运行）与 GitHub
  建仓 / Commit 推送是单独授权的后续步骤（本任务只本地提交，不 push）。
- **M4 性能与稳定**：墙面大图纹理降采样与共享解码、压缩纹理、光照预算（本轮已把常驻
  17 盏灯收敛为活动画站 2 盏聚光、非活动站灯光与铭牌隐藏）、自适应分辨率；稳定性侧
  已落地 45 模拟分钟 Node 确定性浸泡（`test/soak-simulation.test.mjs`）、视图定时器袋
  与存档边界封顶、下载执行器 shutdown 及对应单测，并给出中文 30 分钟头显浸泡协议
  [docs/SOAK_CHECKLIST.md](docs/SOAK_CHECKLIST.md)；真机 30 分钟无崩溃与 72 fps
  验收仍待所有者在头显上执行。
- **字体与引导打磨**：自托管 Noto Serif SC / 思源宋体子集 woff2（当前中文衬线走系统
  Songti / Noto 回退）；按 `docs/GDD.md` §3.2 补完整的首 60 秒引导编排；把 Chrome
  CDP 冒烟脚本沉淀为仓库内的 DOM 冒烟测试。
- **v1.1 候选**：旋转碎片难度、更多画作与 DLC、云存档 / 账号（GDD 明确 v1 不做多人、
  UGC、真人配音与云存档）。

设计与验收基线见 [`docs/GDD.md`](docs/GDD.md)，技术笔记见
[`docs/TECH_NOTES.md`](docs/TECH_NOTES.md)，30 分钟头显浸泡协议与风险对照见
[`docs/SOAK_CHECKLIST.md`](docs/SOAK_CHECKLIST.md)，历史 QA 截图见 [`docs/media/`](docs/media/)。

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
open <http://127.0.0.1:8080/> (or `npm run serve`). Tests: `npm test` — 117
`node:test` cases covering the DOM-free logic cores, i18n parity (244 keys per
locale), save schema, download protocol, guide geometry, counter language refresh
and the 60 px hit-area / text-scale CSS contract, plus a deterministic 45-minute
soak simulation (`test/soak-simulation.test.mjs`: seeded clock, session/pause/language
cycles, persistence round-trips, bounded collections and timer cleanup) and a timer-bag
unit suite; 26 Kotlin JVM tests cover the bridge policy, haptic cue mapping, download
parsing, the download executor lifecycle and the manifest permission assertion; 44
Python unittest cases for the Vibe Lab checker and 22 Pillow-based icon-pipeline cases
(66 Python cases in total under `python3 -I -m unittest discover -s tools` with Pillow;
the 22 icon cases skip without Pillow). The Chinese 30-minute headset soak protocol and
risk map live in `docs/SOAK_CHECKLIST.md` (the on-device run is the owner's manual
acceptance; no adb was run by the automation).
Code is MIT ([LICENSE](LICENSE)); three.js is MIT
under `web/vendor/` (both `three.module.min.js` and `three.core.min.js` are
required); paintings are Public Domain / PD-Art scans and environment/audio assets
are CC0 — the full ledger is [`web/art/CREDITS.json`](web/art/CREDITS.json) and
[`ASSET_CREDITS.md`](ASSET_CREDITS.md). A bilingual privacy policy is in
[`PRIVACY.md`](PRIVACY.md) and reachable from the in-app credits modal.

An offline Android Spatial host now ships at the repository root: a single
`:app` Application module (Gradle 8.13 / AGP 8.13.2 / SDK 35-min32 /
arm64-v8a / 16 KB alignment) hosts the same `web/` core in a Spatial Compose
panel WebView via `WebViewAssetLoader` on `https://appassets.androidplatform.net/`
(file/content access and external navigation disabled, no INTERNET permission;
only the normal-level `VIBRATE` permission is declared). The minimal
`MemeMuseumHost` JS bridge exposes only `getLocale`, `saveGet`, `savePut`
(`meme-museum:` key prefix, 128-char key / 256 KiB payload caps) and `vibrate`
(100 ms cap); production haptics prefer the PICO Spatial
`LocalHandControllerHaptic` custom controller pulse with a system Vibrator
fallback, and the web core feature-detects the bridge and falls back to
localStorage. Back/Menu keys (first press only, repeat filtered) call
`window.__mmPause()` for the pause menu; the activity forwards pause/resume
lifecycle events (`meme-background` / `meme-foreground`) to the page; the file
chooser backs JSON import and a `DownloadListener` + MediaStore writer persists
exported saves and the share-card PNG to `Download/MemeMuseum/` with an
`__mmDownloadResult` callback so the UI reports success only after the real
write. `tools/vibelab_check.py` v1.2.0 passes against the JDK17 release APK
with zero warnings, and the store icon/R1001 layers, wide poster, square poster
and seven detail screenshots are original Meme Museum artwork and real captures.

Roadmap: (1) the immersive WebXR puzzle layer (DOM-in-XR or XR-native panels with
PICO controller/hand input; the XR button stays hidden unless a real `openXR`
seam exists); (2) real-headset/ADB acceptance — controller motor haptics, install
and runtime — before the Vibe Lab submission (the automated 2D and JVM/CDP
verification is complete; adb was intentionally not run while the user is using
the headset), plus the authorized GitHub push; (3) texture/VRAM and lighting
passes, adaptive resolution and device soak tests; (4) a self-hosted subset Chinese
serif webfont and the full first-60-second onboarding choreography. See
[`docs/GDD.md`](docs/GDD.md) for the design baseline.
