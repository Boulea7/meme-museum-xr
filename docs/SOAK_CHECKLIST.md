# 30 分钟头显浸泡验收清单（Soak Checklist）

本清单对应赛事要求的「连续 30 分钟无崩溃运行」验收，以及 `test/soak-simulation.test.mjs`
自动化浸泡模拟的人工补充部分。游戏核心是 `web/` 下的零依赖 ES Module（在 Android
WebView 中运行），Kotlin 侧 `app/` 只是薄宿主（WebView + JS 桥 + 震动 + 下载）。
因此稳定性风险分两层：

- **逻辑/资源层**（状态机、定时器、存档、集合边界、音频节点）：已由 Node 确定性浸泡
  测试与既有单测覆盖，见文末「自动化模拟结果」。
- **真机/渲染层**（PICO WebView + three.js WebGL、真实音频输出、手柄输入、温控与内存）：
  自动化桩没有 WebGL/音频设备，必须由所有者按本清单在头显上执行一次 30 分钟浸泡。
  本次任务期间头显正在使用，自动化流程未执行任何 `adb` 命令；下面的 adb 命令供
  所有者本人在方便时运行。

## 1. 准备（约 5 分钟）

1. 构建并安装 debug 包（在仓库根目录；本机 JDK 21）：

   ```sh
   export JAVA_HOME=$HOME/.local/share/mise/installs/java/temurin-21
   export ANDROID_HOME=$HOME/Library/Android/sdk
   ./gradlew --offline assembleDebug
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```

   云口径 release 包（`./gradlew --offline assembleRelease`，产出
   `app/build/outputs/apk/release/app-release-unsigned.apk`）不能直接 `adb install`
   （未签名）；本机头显验收可用
   `./gradlew --offline assembleRelease -Pvibelab.localDebugSigning=true`
   生成 debug 签名的 release 包。
2. 头显电量 ≥ 80% 或接上电源；记下开始时的机身温度与环境温度。
3. （可选）连接 adb 并清空日志、开始内存采样，命令见第 4 节。
4. 戴上头显，在 PICO 桌面找到「抽象名画馆 · 黄团修复师」并启动。

## 2. 30 分钟浸泡流程

建议实际跑 **35–40 分钟**，给赛事要求的 30 分钟留余量。全程不要重启应用；
除特别说明外，用手柄射线/扳机或头显内指针操作面板（桌面浏览器的鼠标键盘路径与
WebView 内的 DOM 事件路径共用同一套 `web/input.mjs` 路由）。

### 0–5 分钟：启动与第一幅画

- 标题画面停留约 10 秒，确认标题、双语按钮、设置入口正常，无黑屏/白屏/报错弹窗。
- 点「开始」，确认 HUD（修复进度 0/6、星星 0）与底部 6 个站点按钮出现，
  60 秒零文字引导自动开始（黄团指向 1 号站）。
- 进入 1 号站（蒙娜丽莎·找黄团，5 个目标）：
  - 用 dwell 凝视或点击抓到至少 2 个黄团；
  - 点一次「提示」（HUD 灯泡或按 H），确认字幕与提示脉冲出现；
  - 抓完全部 5 个，等待修复过场（涟漪 + 光扫，约 2.6–5.2 秒）与证书面板弹出；
  - 确认 HUD 变为 `修复进度 1/6`，证书归档里出现第 1 张证书。
- 听感：开场环境循环音、UI 滴答、抓取音、完成琶音应清晰，无爆音/重复叠加。
- **站点传送方位声像（本轮新增，真机耳验项，非合并门禁）**：从画廊中央点底部
  dock 选站时，传送扫音经 `StereoPanner` 按站点角度声像定位——1 号蒙娜丽莎
  （-60°）应偏右（pan ≈ +0.5）、6 号维纳斯（-120°）偏左（≈ -0.5）、3 号呐喊
  （0°）最右（+1）、5 号冲浪里（180°）最左（-1）；切 English/改音量不影响声像。
  Node 单测只验证路由与 pan 数值（`test/audio.test.mjs`、`test/catalog.test.mjs`），
  PICO WebView 的 StereoPanner 实际听感、蓝牙耳机/扬声器相位与音量平衡必须由
  所有者在头显上耳验；若某设备不支持 `createStereoPanner`，代码自动回退总线
  直连（居中），不得报错或静音。

### 每 5 分钟循环（第 5、10、15、20、25、30、35 分钟各做一轮）

每轮按下面清单操作，并在第 5 节记录表中打勾/记异常：

1. **换站**：从底部 dock 或地图进入一个本轮还没玩过的站点；三类谜题都要轮到：
   - 找黄团（p1 蒙娜丽莎 5 目标、p6 维纳斯 4 目标）；
   - 顺序点亮（p2 星月夜 5 音、p4 戴珍珠耳环少女 3 音）；
   - 归位拖拽（p3 呐喊 2×3 共 6 块、p5 神奈川冲浪里 3×3 共 9 块）。
2. **一次完整交互**：至少完成当前谜题（`qaComplete` 式的真实通关路径就是逐个
   操作到完成；手动时可直接把目标做完），等过场与证书；若时间紧，至少制造
   3–5 次有效操作并触发一次错误反馈（顺序按错、瓷砖放远）。
3. **语言切换**：在设置或 HUD 点语言按钮，中↔英各一次；确认站点名、计数
   （如 `黄团 2/5` ↔ `Blobs 2/5`）、按钮文案立即切换，无残留旧语言。
4. **面板开合**：打开「地图」再切到「证书」页签，确认 6 张证书卡 + 已获得的
   证书正常；关闭。打开「素材与许可」「隐私政策」各一次并关闭。
5. **暂停/设置**：按手柄 Menu/Start 或 Esc/暂停按钮打开暂停菜单 → 进设置：
   拖动一个音量滑条、切换「字幕/减弱动效/高对比/震动」任一开关、改一次
   文字大小或 dwell 时长 → 关闭设置回到暂停菜单 → 继续。确认暂停期间过场
   计时冻结、恢复后能正常提交证书（这是本次自动化重点模拟的路径）。
6. **提示与闲置**：在谜题中按一次提示；然后停止操作约 25 秒，确认 20 秒闲置
   提示（黄团探头 + 脉冲下一个目标）最多触发一次且不会连续刷屏。
7. **前后台切换**：按 PICO Home 回到桌面约 10 秒，再回到应用；确认音频被
   挂起后能恢复、存档已落盘、画面与谜题状态不丢（`LaunchActivity` 会派发
   `meme-background`/`meme-foreground` 并暂停/恢复 WebView 定时器）。
8. **采样**：运行第 4 节的内存/帧统计命令（可选），记录 PSS 与 Janky frames。
9. **体感记录**：留意头显温度、手柄电量、是否有眩晕/掉帧/输入无响应。

### 第 30–35 分钟：收尾与终章

- 确保 6 个站点全部修复过一次；第 6 张证书后应出现「全修复」终章（暖光 +
  六个站点扫光 + 终章分享卡），关闭终章。
- 终章按钮区第一行应为并排的「分享给朋友」（主按钮）与「保存分享图片」
  （次按钮），下方整行「查看证书墙」「继续漫游画廊」；两个关闭钮的无障碍
  名称随语言在「关闭 / Close」间切换。
- **真机分享面板（本轮新增，非自动化门禁）**：在 PICO WebView / 系统浏览器
  点「分享给朋友」，确认 Web Share Level 2 文件路径能弹出系统分享面板且
  分享的是 `meme-museum-restorer-share.png`（1080×1350 PNG）；若宿主不支持
  `navigator.canShare({files})`，应回退到与「保存分享图片」相同的
  MediaStore 写入并显示「分享卡已保存到下载目录（MemeMuseum 文件夹）」提示；
  取消分享（AbortError）应静默无错误提示。桌面 Chrome 无头捕获只验证按钮、
  文案与回退保存链路，分享面板本身必须在真机/真浏览器人工确认。
- 在暂停菜单选「返回标题」，再点「继续」：应回到上次站点的已修复静态视图，
  点「重玩」可重新进入该谜题（最佳星级/最佳时间/证书保留）。
- 在标题画面静置 2 分钟（观察闲置动画与音频循环），再做一次前后台切换。
- 最后在标题画面按返回/手柄 B：Web 接缝返回 false 时 Activity 应正常退出，
  不弹「应用无响应」、不残留进程（可用 `adb shell ps | grep mememuseum` 确认）。

## 3. 观察项与通过/失败标准

| 观察项 | 怎么观察 | 通过标准 | 失败信号（出现即记录并截图/抓 log） |
| --- | --- | --- | --- |
| 崩溃 / ANR | 全程操作；logcat 无 `FATAL EXCEPTION` / `ANR in io.github.boulea7.mememuseum` | 30 分钟内 0 次崩溃、0 次 ANR；退出后进程正常结束 | 闪退、回到 PICO 桌面、系统「无响应」弹窗、logcat FATAL |
| 卡顿（stutter） | 相机滑翔（<600 ms）、修复过场、终章扫光时目视；`dumpsys gfxinfo` Janky frames | 无持续 >1 s 的冻结；过场/滑翔无明显掉帧到不可玩；30 分钟 Janky 比例建议 < 10% 且不随时间恶化 | 画面长时间卡住、过场停在「修复中」、帧统计 Janky 持续增长 |
| 音频 dropout | 环境循环是否连续；多次抓取/提示/完成音是否重叠或丢失 | 环境音循环无明显断点；UI 音不出现持续叠加/爆音；前后台切换后音频恢复 | 静音、杂音、声音重复叠放、切换后台后永久无声 |
| 输入丢失 | 手柄射线点击/dwell、Menu/Start 暂停、返回键 | 每次有效操作都有视觉/听觉反馈；暂停键一次只切一次（250 ms 合并） | 点击无反应、暂停菜单反复 toggle、返回键直接退出应用 |
| 发热（thermals） | 头显外壳温度、`dumpsys thermalservice`、是否降频 | 30 分钟后温热可接受，无高温警告；热状态不超过 `THROTTLING` 档 | 烫到不适、系统热警告、因降频导致明显卡顿 |
| 内存 | 每 5 分钟 `dumpsys meminfo` 的 TOTAL PSS；`dumpsys gfxinfo` | 预热 3 分钟后 PSS 不出现单调爬升；30 分钟增幅建议 < 20%；无 OOM | PSS 持续线性上涨、Graphics/Native 异常增长、logcat `OutOfMemoryError` |
| 存档 | 每轮切换/退出后重进 | 进度、语言、设置、证书与离开时一致；损坏存档有兜底 | 进度回档、设置丢失、重进后白屏/卡在标题 |
| 布局 | 各面板/证书/终章在 1280×720 面板内 | 无裁切、无卡片在折叠处被切、无重叠（与商店截图验收同口径） | 文字/按钮超出面板、证书卡重叠、CJK 行首出现 closing punctuation |

任一「失败信号」出现：记录时间点、当时所在站点/操作、`adb logcat` 与
`dumpsys meminfo` 输出、设备型号与系统版本、应用 commit（`git rev-parse HEAD`），
然后按 `docs/TECH_NOTES.md` 的排查路径定位。

## 4. 可选 adb 采样命令（所有者本人运行）

以下命令只读设备状态，不安装、不点击、不修改数据。包名固定为
`io.github.boulea7.mememuseum`（若通过 Vibe Lab 云装包且包名不同，用
`adb shell pm list packages | grep -i meme` 确认）。

```sh
# 设备连接与包确认
adb devices
adb shell pm list packages | grep -i meme

# 每 5 分钟一次的内存快照（宿主侧保存到 /tmp）
adb shell dumpsys meminfo io.github.boulea7.mememuseum > /tmp/mm-mem-$(date +%H%M).txt
# 只看关键行（PSS 总计 / Java 堆 / Native / Graphics）
adb shell dumpsys meminfo io.github.boulea7.mememuseum | grep -E "TOTAL PSS|TOTAL RSS|Java Heap|Native Heap|Graphics"

# 开始时重置帧统计，30 分钟后读取卡顿帧
adb shell dumpsys gfxinfo io.github.boulea7.mememuseum reset
adb shell dumpsys gfxinfo io.github.boulea7.mememuseum | grep -A3 -i "Janky frames"

# 热状态（PICO/Android 版本输出字段略有差异）
adb shell dumpsys thermalservice | grep -iE "mStatus|Temperature|THROTTL" | head -20

# CPU 占用快照
adb shell dumpsys cpuinfo | grep -i mememuseum

# 日志：先清缓冲，再全程抓取（Ctrl-C 停止）；关注 FATAL/ANR 与 [MemeMuseum]
adb logcat -c
adb logcat -v time | grep -iE "MemeMuseum|AndroidRuntime|FATAL|ANR in|chromium|Console"

# 退出后确认进程已结束
adb shell ps -A | grep -i mememuseum
```

说明：WebView 内的 `console.error('[MemeMuseum] ...')` 会经 Chromium 日志
通道输出；自动化测试中帧循环错误被捕获且只记录一次
（`web/scene.mjs` 的 `frameErrorLogged`），真机若反复出现同一帧错误请连同
logcat 反馈。

## 5. 风险 → 代码位置对照与处置

| 30 分钟风险 | 代码位置 | 现有处置 | 自动化覆盖 |
| --- | --- | --- | --- |
| 渲染帧循环抛错导致 rAF 链永久中断、每帧分配 | `web/scene.mjs` `setAnimationLoop`（约 840–926 行）；dt 钳制 0.05（847）；复用临时 Vector/Quaternion（807–809）；finale 的 `new T.Color` 仅在 7 秒终章内（764） | 帧回调整体 try/catch，错误只记一次且循环存活（920–925）；上下文丢失/恢复监听（776–777），恢复后延迟 reload | 桩无 WebGL，场景构造按预期失败并走 DOM 兜底；真机渲染路径需本清单目视 |
| 全局 UI 定时器（toast/字幕/重置确认/终章）残留 | `web/app.mjs` `toast`（98–104）、`showSubtitle`（105–115）、重置 arm（459–494）、`finaleTimer`（472、755、904–909） | 重设前 `clearTimeout`；重置确认、返回标题、重置存档都清理 `finaleTimer`/`resetArmTimer` | 浸泡 B 结束时断言假时钟队列 `timeouts=0`、`intervals=0` |
| 谜题视图反复开合后，装饰定时器打进已销毁视图、迟到回调串到新视图 | `web/puzzles/view-util.mjs` `createTimerBag`（48–75，本轮新增）；`find.mjs`（139、305）、`sequence.mjs`（128、302）、`tiles.mjs`（139、612） | 每个视图一个 timer bag，所有一次性回调（引导脉冲、涟漪、星星粒子、错误抖动、提示高亮、完成 choke、瓷砖吸附）经 `later` 登记，`destroy()` 调 `clearAll()`；完成提交仍有 stage 单一 commit choke 与 `isSeededComplete` 重开对账 | `test/timer-bag.test.mjs` 4 个用例；浸泡 B 数十次开合/重玩后队列清空、shell 监听器计数不增长 |
| 引导导演脚本定时器/跟踪 interval 泄漏、重复标记 DOM | `web/guide.mjs` 定时器 Set 与 `clearTimers`（247–262）、`startTrack/stopTrack`（113–124）、`start/cancel/complete/setPaused`（373–462）；`web/guide.mjs` `marked` Map（249） | 所有 arm 定时器入 Set，cancel/complete/start 全清；overlay 失活停 interval；marked 节点 unmarkAll | `test/guide.test.mjs` 全套；浸泡 A 3 个完整周期后无残留定时器；浸泡 B 队列断言 |
| WebAudio 振荡器/增益节点累积、AudioContext 不释放 | `web/audio.mjs` `scheduleChirp` 每 voice `onended` 断开 env/filter/LFO（94–103）；`playSample`（254）、`blip`（279）断开 gain；ambience 单源守卫（228–239）；`dispose()` 关闭 ctx（302–306） | 短音节点自动断开；环境循环只有一个 source；背景/暂停 suspend，前台手势 resume | `test/audio.test.mjs` 节点释放断言；浸泡中大量音效调用在无 AudioContext 桩下安全 no-op；真机音频需第 3 节目视/耳验 |
| Android 音频资源（SoundPool/MediaPlayer/AudioTrack） | Kotlin 侧无任何音频播放器；声音全部由 WebView 内 WebAudio 与打包 ogg 采样承担 | 不存在原生音频句柄泄漏面 | 代码审计确认；真机听感走第 3 节 |
| 列表/Map/缓存无界增长 | `web/catalog.mjs` `STATION_COUNT=6`；`web/state.mjs` 证书去重与 ≤7（229–249、299–309）、`sanitizePuzzleState`（281–305，本轮新增）、存档 200k 字符上限（316）、损坏备份保留 3 份（444–451）；`web/vandal.mjs` `imageCache` 按 6 画缓存 Promise、失败即删（669–686）；桥 256 KiB 上限（`BridgePolicy.kt`） | 所有集合按目录目标数封顶；存档解析对外部数据做白名单/去重/截断；宿主桥 key 前缀与载荷校验 | 浸泡 A 每 tick 断言全部集合上限与唯一性；新增 `test/state.test.mjs` 两个边界用例 |
| Bitmap / 图片内存持有 | Kotlin 侧不持有 Bitmap；图片解码在 WebView/Chromium 内；下载写 MediaStore 用 `use { it.write(...) }` 并在失败时删除行（`HostDownloadListener.kt` 60–87） | 无原生 Bitmap 缓存；WebView 在 Compose `DisposableEffect.onDispose` 中 stopLoading/removeJavascriptInterface/removeView/destroy（`MemeMuseumWebView.kt` 132–153） | 代码审计；真机 Graphics/PSS 采样 |
| Compose 重组 / 重复注册监听器 | `MemeMuseumWebView.kt` `AndroidView` factory 只创建一次 WebView 与桥；`LaunchActivity.kt` 返回回调在 `onCreate` 注册、`onDestroy` 反注册（56–64、164–180）；文件选择回调完成/取消清理（116–144）；`web/input.mjs` 监听器集中注册且提供 `dispose()`（183–215）；stage shell 按钮只建一次（`puzzle-stage.mjs` 98–99），视图节点随 `surface.innerHTML=''` 与 `view.destroy()` 移除（175–179） | 单一写入者、生命周期成对清理；vanilla 核心无重组，重复开合只换 surface 子树 | 浸泡 B 断言 dock/stage 按钮监听器 Set 大小恒为 1、`.puzzle-stage`/`#guide-layer`/`#reward-panel`/`#finale-modal` 各 1 个 |
| 下载单线程 Executor 永不关闭 | `app/src/main/kotlin/.../web/DownloadExecutor.kt`（本轮新增）；`HostDownloadListener.shutdown()`；`MemeMuseumWebView.kt` onDispose 调用（138） | 守护线程 + 面板销毁时 `shutdown()`，避免重建面板泄漏空闲 worker | 新增 `DownloadExecutorTest` 2 个 JVM 用例（任务线程名/守护属性、shutdown 可观测且不打断已排队任务） |
| WebView 定时器/可见性与 Activity 生命周期错配 | `LaunchActivity.onPause/onResume`（87–109）派发 `meme-background/foreground` 并 `onPause/pauseTimers`、`onResume/resumeTimers`；`onDestroy` 清理（164–180）；`web/lifecycle.mjs` 四信号门控 + XR session 监听清理（5–45） | PICO DecorView 强制 VISIBLE 的兼容在 `SpatialVisibleWebView`（`MemeMuseumWebView.kt` 45–85）；后台先通知 JS 持久化再暂停定时器 | `test/host.test.mjs`、`test/dom-smoke.test.mjs`；真机前后台走第 2 节第 7 步 |
| 计数器变负/溢出 | `web/state.mjs` 所有计数经 reducer 自增；`parseSave` 对 stats 做非负有限与 floor（约 371–376）；设置值 clamp | 业务量 45 分钟约数千次动作，远低于安全整数；浸泡断言 `< 1e9` 与 `Number.MAX_SAFE_INTEGER` | 浸泡 A 每 tick 断言 |

## 6. 自动化浸泡模拟结果（本轮新增）

运行方式（零依赖、离线、Node ≥ 20）：

```sh
npm test                                   # 全量 node:test（含浸泡）
node --test test/soak-simulation.test.mjs  # 只跑浸泡
```

`test/soak-simulation.test.mjs` 包含两层，固定随机种子 `0x50A7C0DE` 与确定性
假时钟，重复运行结果一致：

- **Layer A（纯核心，SoakSimulation A）**：驱动真实 `web/state.mjs` 状态机、
  三类谜题纯核心（`puzzle.mjs`）、dwell 状态机、20 秒闲置时钟与 guide 导演，
  共 **2700 个模拟秒（45 分钟）**，每秒约 1 个种子动作（换站/抓目标/顺序按压/
  瓷砖锁定/提示/错误/语言/设置），含 3 次会话开始结束、每 5 分钟暂停窗口、
  多次通关与重玩、每 60 秒 Map 存档往返（45 次 deepEqual）、每 5 分钟宿主桥
  适配器往返（8 次）、9 次损坏备份写入并断言裁剪到 3 份、3 个 guide 完整周期。
  实测驱动墙钟约 **75–90 ms**；输出示例：
  `[soak A] 2700 sim-seconds, 11 completions, 45 round-trips, 1 idle hints, wall ~87 ms`。
- **Layer B（完整组合根，SoakSimulation B）**：用 `test/helpers/mini-dom.mjs`
  解析真实 `web/index.html` 并启动真实 `web/app.mjs`，假时钟下完成脚本化全流程
  （开始 → 键盘选站 → 真实 marker 点击/错误按压/QA 通关 → 过场与证书 →
  地图/证书/设置/语言/暂停 → **过场中暂停 5 模拟分钟后恢复且证书只提交一次**
  → 六站全修复与终章 → 返回标题/继续/重玩 → 存档两次确认重置 → 新档重开），
  随后是 **2700 个种子环境秒**的长会话（指针事件、语言翻转、随机换站通关/重玩、
  地图与暂停循环、提示），每 60 秒做一次存档重载 deepEqual。虚拟时长约 **56 分钟**，
  驱动墙钟约 **170–185 ms**（整个测试文件含 Node 启动与 three 加载约 2.7 s，
  远低于 20 s 上限）。结束时断言：零异常、假时钟队列无残留定时器/interval、
  DOM 中 shell 与监听器数量不增长、粒子节点清空、最终存档与活状态 deepEqual。

本轮为审计发现的廉价真实问题所做的修复（各带单测）：

1. 三个谜题视图的装饰/完成定时器统一走 `createTimerBag`，`destroy()` 全部取消
   （`test/timer-bag.test.mjs`，4 用例）；
2. `parseSave` 在持久化边界对谜题进度数组做白名单/去重/封顶与 placements 清洗
   （`test/state.test.mjs` 新增 2 用例）；
3. Android 下载执行器抽为 `DownloadExecutor` 并在 WebView 销毁时 `shutdown()`
   （`app/src/test/.../web/DownloadExecutorTest.kt`，2 用例）。

当前测试基线：Web `node --test` **157 个用例（156 通过、1 个有意跳过）**；Android JVM 单测
**26 个全部通过**（`./gradlew --offline testDebugUnitTest assembleDebug`）。

### 模拟不能覆盖、必须靠第 2–4 节真机协议覆盖的部分

- 真实 three.js/WebGL 渲染循环、GPU 纹理/阴影内存与每帧实际耗时（桩中 WebGL
  不可用，场景按设计走 DOM 兜底）；
- 真实 WebAudio 输出、AudioContext 在 PICO WebView 上的挂起/恢复与节点回收；
- PICO 手柄射线、控制器 LRA 震动、系统 Vibrator 与 Spatial Haptic 链路；
- 真机 WebView 定时器节流、后台/前台与 PICO OS 6 DecorView 可见性怪癖；
- 30 分钟真实热漂移、内存压力、MediaStore 写入与文件选择器；
- 安装、签名、云构建与商店物料链路。

## 7. 签收记录（所有者填写）

| 项目 | 记录 |
| --- | --- |
| 日期 / 设备型号 / PICO OS 版本 | |
| 应用 commit（`git rev-parse HEAD`）/ 包来源（debug / 云 release） | |
| 开始时间 / 结束时间 / 实际时长（分钟） | |
| 崩溃次数 / ANR 次数 | |
| 六站是否全部修复 / 终章是否出现 | |
| 卡顿 / 音频 / 输入 / 发热 / 内存异常（无则填「无」） | |
| meminfo PSS 起止（MB）/ Janky frames 比例 | |
| 结论（PASS / FAIL）与签名 | |
