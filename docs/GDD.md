# 抽象名画馆 · 黄团修复师 — 游戏设计文档（GDD）

- 游戏名（中文）：抽象名画馆 · 黄团修复师
- 游戏名（英文）：Meme Museum: Blob Restorer
- 文档版本：v1.0（设计定稿，供开发与验收使用）
- 日期：2026-12-04
- 目标平台：PICO Space Pro（WebXR 一体机，主目标）；桌面浏览器（鼠标 + 键盘，用于开发、QA 与试玩）
- 技术形态：WebXR（TypeScript + Three.js + Vite），MIT 代码许可；美术与音频按各自许可随包分发
- 语言：默认简体中文，可一键切换 English；所有文案走 i18n key，不硬编码
- 文档读者：程序、美术、音频、QA、项目负责人。文中所有数值均为可调参数，集中在第 5、16 节的参数表中。

---

## 1. 设计支柱（Pillars）

1. **三分钟一个完整的"修复小仪式"**。每幅画是一个 2–4 分钟的完整循环：被恶作剧 → 动手修复 → 画活过来 → 拿到证书。玩家随时可以摘下头显，进度自动保存。
2. **看和捏就够了，零学习成本**。核心动作只有三种：注视停留（或点击/捏合）、拖拽归位、按顺序点亮。前 60 秒用脚本演出教会第一个动作，不弹图文教程。
3. **温柔的幽默，尊重名画**。笑点来自原创角色黄团的"蠢萌恶作剧"和 meme 式拼贴，不嘲讽作者、不篡改画作核心形象；修复后原画完整、庄重地"活过来"。
4. **坐着也能玩，绝不晕**。默认坐姿视点、瞬间转向、站点传送；没有默认平滑移动，没有强制镜头运动。
5. **博物馆级的视觉克制**。暖白画廊、真实 PBR 材质、柔和灯光、白色液态玻璃 UI；不用黑边框、不用廉价渐变、不堆特效。
6. **移动 XR 上稳住 72fps**。画质服从帧率与舒适度；用烘焙光照、压缩纹理、严格 Draw Call 预算换取"看起来贵、跑起来轻"。
7. **没有失败，只有帮助**。无倒计时、无生命、无错误惩罚；卡住 20 秒黄团就探头提示；星级只与提示使用次数有关，证书人人有份。

---

## 2. 目标玩家与会话长度

### 2.1 目标玩家

| 人群 | 特征 | 本游戏的对应设计 |
|---|---|---|
| 休闲 VR 用户 | 偶尔玩 VR，怕晕、怕复杂操作 | 坐姿、传送、单动作谜题、20 秒提示 |
| 家庭/亲子玩家 | 家长带孩子，对名画有基础教育需求 | 六幅公共 domain 名作 + 铭牌讲解 + 证书收集，幽默但不低俗 |
| 艺术/博物馆爱好者 | 喜欢名画与画廊氛围 | 高保真 PD 画作、修复演出、作品信息卡、证书墙 |
| 无障碍需求玩家 | 可能只用凝视、或需要字幕/降动效 | 纯 gaze-dwell 可通关、字幕、色觉安全高亮、减动效、可调停留时间 |
| 桌面试玩/QA | 无 VR 设备时在浏览器验收 | 完整鼠标键盘映射，与 XR 同一套逻辑 |

不面向：追求高强度动作/竞技的玩家；需要长时间连续站立运动的玩家。

### 2.2 会话长度

- **单个修复单元（一幅画）**：约 2–4 分钟（含演出与证书），与"3 分钟轻量会话"定位一致。
- **一次游戏会话**：建议 1–2 幅画，约 3–8 分钟；玩家可随时退出，自动存档。
- **完整通关（6 幅）**：首次约 18–25 分钟，可分 2–3 次会话完成。
- **通关后**：刷三星、重玩喜欢的画、浏览证书墙与画廊，单次重玩一幅约 2–3 分钟。
- **稳定性验收**：连续运行 30 分钟无崩溃、无内存泄漏（见第 17 节）。

---

## 3. 完整流程与首 60 秒脚本

### 3.1 状态流

```
BOOT（加载/资源校验）
  └─ TITLE（标题画面：开始 / 继续 / 设置 / 语言切换）
       └─ GALLERY（圆形画廊总览：6 个站位 + 地图 + 档案面板入口）
            └─ STATION_INTRO（走到/传送到某站：黄团恶作剧亮相，气泡台词）
                 └─ PUZZLE（三类谜题之一：找黄团 / 归位 / 顺序点亮）
                      ├─ HINT（黄团探头提示，可反复）
                      └─ PUZZLE_COMPLETE（判定完成，锁定输入）
                           └─ RESTORE_CINEMATIC（画作"复活"演出 4–8 秒）
                                └─ CERTIFICATE（修复证书卡 + 星级 + 用时）
                                     └─ ARCHIVE_PANEL（画廊地图 + 证书墙，自动收录）
                                          └─ GALLERY（可去下一站 / 重玩 / 打开档案）
                                               └─ ALL_COMPLETE（6 证集齐：通关仪式）
```

- 任意时刻可打开 **修复档案面板**（画廊地图 + 证书墙，即任务要求的"第二个窗口/面板"）；面板是世界空间液态玻璃窗口，不离开画廊场景。
- 暂停/设置面板可从菜单键或 Esc 打开；设置实时生效并持久化。
- 退出到标题不丢失进度；"继续"直接回到画廊并高亮下一幅未修复的画。

### 3.2 首 60 秒脚本（新玩家零文字教程成功路径）

设计原则：**只教一个动词——"盯住/点一下发光的东西"**；所有引导都是场景内演出 + 黄团气泡，不出现模态教学弹窗。下表为脚本节拍（时间为从点击"开始修复"起算）。

| 时间 | 画面与演出 | 交互/系统 | 文案（key 见第 14 节） |
|---|---|---|---|
| 0:00–0:05 | 标题画面：暖白画廊背景虚化，馆名居中，黄团在标题右侧原地弹跳挥手；底部大按钮「开始修复」（高 64dp）；右上角「中文 / EN」 | 点击/凝视停留/扳机均可开始；首次启动默认 zh-CN | `app.title`、`menu.start`、`lang.toggle` |
| 0:05–0:12 | 淡入圆形画廊（0.8s 淡入 + 轻微暖光）；黄团从 1 号画方向小跑至玩家前方 1.6m 处，waddle 动画 + 咯咯笑 | 相机位于中央坐姿视点，高度 1.5m；无任何移动要求 | `blob.greeting`（气泡 + 字幕 + 合成笑声） |
| 0:12–0:20 | 黄团转身指向入口右侧 1 号站；地面出现发光传送环与脚印，呼吸缩放；环上方悬浮「前往 1 号展厅 · 蒙娜丽莎」 | 视线/鼠标移到环上出现进度环；dwell 600ms 或点击/扳机 → 0.25s 白光淡入传送至 1 号站坐姿视点（画心距眼 2.4m） | `gallery.goStation`、`p1.title` |
| 0:20–0:30 | 蒙娜丽莎占视野主体；肩后探出的**大黄团**带青色脉动引导环 + 四角括号（全游戏最强引导）；黄团在画框左侧探头 | 目标可交互；准星移上去显示环与 600ms 停留进度 | `p1.blobLine1`：「先找到最大的我！盯着我，或者点我一下～」 |
| 0:30–0:40 | 玩家完成第一次确认：大黄团"啵"地缩成金色星点飞入顶部修复槽；播放收集音；HUD 进度「黄团 1/5」，第一个圆点点亮 | 验证核心动词成功；控制器轻微震动 30ms | `hud.findProgress`（`黄团 {found}/{total}`）、`sfx.collect` |
| 0:40–0:50 | 背景石桥洞中的迷你黄团自动播放一次 1.2s 高亮脉冲（仅前 2 个目标给强引导）；玩家完成第二次收集 | 第二次成功后进度 2/5；黄团 giggle | `p1.blobLine2`：「对！就是这样，剩下的都藏起来啦～」 |
| 0:50–1:00 | 任务卡从右侧滑入：「找到全部 5 只黄团」+ 灯泡提示按钮 + 地图按钮；黄团退回画框边挥手；HUD 保持 | 玩家已掌握全部所需操作；若 20s 无操作，进入第 6 节提示流程 | `p1.objective.find`、`hud.hint`、`hud.map` |

验收含义：一个从未看过说明的玩家，在 60 秒内必然完成 2 次有效收集并理解"注视/点选 → 收集 → 进度增加"。脚本中所有引导目标都有"自动高亮 + 大命中区 + 音效"三重兜底。

---

## 4. 六幅画作详细设计

> 通用结构：每幅画包含【恶作剧】【谜题类型与目标数】【交互参数】【提示文案】【成功台词】【复活演出】【证书】。画作素材均为公有领域扫描件（PD-Art / Wikimedia Commons 等），合规细节见第 19 节。所有台词同时进入第 14 节双语字符串表。

### 4.1 第 1 站 ·《蒙娜丽莎》（Mona Lisa）

- 作者：列奥纳多·达·芬奇（Leonardo da Vinci，1452–1519，逝世逾 100 年）
- 年代/馆藏：约 1503–1519；卢浮宫（使用 PD 高清扫描/PD-Art 版本）
- 站位与视点：画廊顺时针第 1 站（入口右侧）；画心高 1.65m，坐姿视点距画 2.4m，画宽约 1.5m（世界尺度按原画比例放大展示）。

**黄团的恶作剧（具体）**
黄团本尊挤在蒙娜丽莎左肩后方，半个圆身子探出来，两只短圆手举在头顶比"耶"，圆点眼弯成笑眼；它还在达·芬奇背景风景里留了 4 只迷你黄团：①石桥桥洞正中；②河面反光的亮斑里；③远处蜿蜒小路上；④山顶岩石凹陷处。画框下沿另有一张歪贴的"黄团到此一游"小贴纸（纯装饰，随修复完成消失，不计目标）。恶作剧只发生在背景与画框边缘，不遮挡、不改写蒙娜丽莎的脸。

**谜题类型：找黄团（gaze-dwell / 捏合 / 点击）**
- 目标数：**5**（1 只大 photobomb + 4 只迷你）。
- 引导：第 1 个（肩后大黄团）与第 2 个（桥洞）在开局脚本中给强引导；其余 3 个仅在悬停/凝视时高亮。
- 命中判定：大目标碰撞球半径 0.11m；迷你目标 0.085m（屏幕投影不小于 48px）。
- 收集反馈：目标 450ms 收缩 + 金色星粒 + `sfx.collect`（音高随收集数递增）；顶部进度槽 5 个圆点逐一点亮。

**提示文案（20s 闲置探头 / 提示按钮）**
> 「我好像……躲在她肩膀后面？桥洞、小河、小路和山顶上，也有我的小伙伴！」
> EN: "I'm probably hiding behind her shoulder… and my little buddies are in the bridge, the river, the path and the hilltop!"

**成功台词（修复完成时黄团说）**
> 「哇——蒙娜丽莎的微笑回来啦！她刚才……是不是对我眨了下眼？」
> EN: "Whoa — the Mona Lisa's smile is back! Did she just… wink at me?"

**"画活过来"演出（约 5 秒，可在减动效下缩短为 2.5s 光扫）**
- 三层视差：画框/前景、人物、远景山水按头部视线做 ≤2° 的缓慢深度视差（shader 层位移，非相机移动）。
- 河面波光缓慢流动；远景雾气轻移。
- 蒙娜丽莎嘴角做幅度 2% 的局部柔和形变（极轻的"微笑呼吸"），不做夸张表情。
- 一道暖金色光扫从左至右掠过画面（2.5s），伴随少量尘埃粒子；最后 1s 证书卡从画框方向飞出到面板位。

**证书**：`cert.p1`「修复证书 No.01 · 蒙娜丽莎的微笑」，卡面含原画小图、三星槽、用时、日期。

---

### 4.2 第 2 站 ·《星月夜》（The Starry Night）

- 作者：文森特·梵高（Vincent van Gogh，1853–1890）
- 年代/馆藏：1889；MoMA（使用 PD 扫描版本）
- 站位：顺时针第 2 站；视点距画 2.4m。

**黄团的恶作剧（具体）**
黄团把夜空里 5 个主要光点（漩涡旋眼 + 4 颗大星 + 月亮中的 5 个关键位置）替换成了自己的圆脸——黄色圆脸上是圆点眼和傻笑，星星的光芒还在，但星心变成黄团；它本人骑在漩涡中心一颗旋转的星星上打旋；村庄教堂尖顶旁多了一个黄团涂鸦。被替换的光点"熄灭/错位"，夜空漩涡的笔触路径在修复模式下显现为一条淡淡的螺旋轨迹。

**谜题类型：顺序点亮（sequence）**
- 序列长度：**5**（参数范围 3–5）。
- 正确顺序由画作本身暗示：**沿漩涡笔触的螺旋走向，从最中心的旋眼开始，顺着旋转方向一圈圈向外，最后点亮最大的月亮**。修复模式下螺旋轨迹以低透明度虚线呈现，当前应点亮的目标有极弱呼吸光（不直接编号，靠路径方向引导；使用提示时才高亮下一个）。
- 顺序 ID 与位置：`S1` 漩涡旋眼（画面中部偏左最亮涡心）→ `S2` 内圈右上大星 → `S3` 左侧大星 → `S4` 右下大星 → `S5` 右上角月亮。
- 确认方式同通用规则（dwell 600ms / 扳机 / 捏合 / 点击）。
- 正确：光点点亮为暖金色并播放五声音阶中递增的一个音（C-D-E-G-A 对应 5 步），螺旋线段随之亮起延伸。
- 错误：被选光点琥珀色轻晃 300ms + 黄团"哎呀"软音；**不重置已完成进度、不扣星、不失败**；同时下一个正确目标播放 1s 提示脉冲（视为一次提示，计入 `hintsUsed`）。

**提示文案**
> 「顺着漩涡的圈圈走！从最中间的旋眼开始，一笔一笔往外转，月亮排在最后～」
> EN: "Follow the swirl! Start at the very center of the vortex, spiral outward stroke by stroke, and the moon goes last!"

**成功台词**
> 「星星全都回到自己的位置啦！今晚的夜空，比我的涂鸦亮一百倍！」
> EN: "All the stars are back where they belong! Tonight's sky is a hundred times brighter than my doodles!"

**"画活过来"演出（约 6 秒）**
- 漩涡笔触 shader 缓慢旋转流动（笔触方向光流），11 颗星按各自频率闪烁，月亮呼吸式明暗。
- 星尘粒子沿螺旋缓慢漂移；暖光扫过；证书飞出。

**证书**：`cert.p2`「修复证书 No.02 · 星夜的漩涡」。

---

### 4.3 第 3 站 ·《呐喊》（The Scream）

- 作者：爱德华·蒙克（Edvard Munch，1863–1944）
- 年代/版本：1893 年版（PD-Art / Wikimedia 公有领域扫描）
- 合规注记：蒙克逝世于 1944 年，按"作者逝世逾 100 年"的保守 heuristic 不完全满足；但 1893 年画作在美国因出版年代（1929 年前）已属公有领域，在中欧/中国的著作权保护期（作者死后 70 年/50 年）亦已届满。上线前须由法务按发行地区复核具体扫描件的许可标签，优先使用 PD-Art 标注 `Public Domain` 的版本（见第 19 节）。

**黄团的恶作剧（具体）**
黄团站在呐喊者右侧，模仿双手捧脸、张嘴呐喊的姿势，它的"声波"把天空与峡湾的波纹变成一圈圈小黄团；它的呐喊太响，把整幅画震成了 **2×3 共 6 块碎片**，碎片散落在画前弧形修复托盘上，碎片上还留着它的涂鸦（右侧碎片上是"黄团版呐喊"，中部碎片上是黄团波纹）。

**谜题类型：归位拖拽（tile snap）**
- 网格：**2 列 × 3 行 = 6 块**（v1 碎片保持正向、不旋转，只打乱位置，保证温和难度）。
- 槽位：画框内显示原画面的 25% 透明度剪影底图 + 细网格线，标明每块的家。
- 拖拽：射线指向碎片按住扳机/捏合/鼠标左键拖动，碎片沿画作前平面跟随（深度固定在画平面 ±0.1m）；桌面也可直接鼠标拖。
- 吸附：碎片中心进入正确槽位 **0.12m**（世界距离，2.4m 视距下约 3°；桌面兜底 80px）半径时，120ms lerp 吸附锁定，播放柔和"咔嗒"音 + 手柄 20ms 轻震；锁定后该碎片上的黄团涂鸦以 400ms 淡出愈合。
- 放错位置：碎片停在释放处（或平滑回到托盘，二选一，默认停在释放处便于继续），不吸附、无惩罚。
- 全部 6 块锁定 → 画作拼合完整，最后一块的"黄团呐喊"涂鸦淡去，原呐喊者完整。

**提示文案**
> 「我的呐喊声波把画震成六块啦……把碎片拖回淡淡的影子上，靠近了它们会自己吸住的！」
> EN: "My shout shook the painting into six pieces! Drag each tile onto the faint outline — they'll snap right in when they're close!"

**成功台词**
> 「嘘——听，画里的风又恢复正常了。刚才那声……是我打的嗝。」
> EN: "Shhh — listen, the wind in the painting is normal again. That shout earlier… was just my hiccup."

**"画活过来"演出（约 5 秒）**
- 天空红橙波纹 shader 缓慢扩散流动，峡湾水面轻颤；呐喊者与桥栏做极轻微视差。
- 暖光扫过拼合缝（拼缝在光扫中消失）；证书飞出。

**证书**：`cert.p3`「修复证书 No.03 · 呐喊的回声」。

---

### 4.4 第 4 站 ·《戴珍珠耳环的少女》（Girl with a Pearl Earring）

- 作者：约翰内斯·维米尔（Johannes Vermeer，1632–1675）
- 年代/馆藏：约 1665；莫瑞泰斯皇家美术馆（使用 PD 扫描）
- 站位：顺时针第 4 站（与第 3 站隔中央动线相对）。

**黄团的恶作剧（具体）**
黄团把少女耳上的珍珠耳环换成了一颗"黄团珍珠"——圆滚滚的小黄团挂在耳钩上，还会眨圆点眼；同时它"吹灭"了画面里三处光泽：珍珠的高光、头巾蓝色褶皱的高光、肩头与衣领的暖白反光。画面整体因此略暗、略平。

**谜题类型：顺序点亮**
- 序列长度：**3**（全游戏最短序列，作为顺序类的温和教学）。
- 顺序由画作光照暗示：光源来自左上方窗光，按**从最亮到最暗的光泽层级**依次点亮：
  - `L1` 珍珠耳环（画面最亮焦点；点亮时"黄团珍珠"啵地弹走，真珍珠归位）
  - `L2` 头巾顶部的蓝色褶皱高光
  - `L3` 左肩与衣领的暖白反光
- 修复模式下三处光点保留原画明暗层级（L1 最亮、L3 最柔），玩家可据亮度判断顺序；错误反馈与 P2 相同（轻晃 + 软音 + 下一点脉冲提示，不重置）。
- 每步正确播放三音递增（如 E-G-C）。

**提示文案**
> 「光从左边的窗户来哦——先点亮最亮的珍珠，再是头巾的蓝高光，最后是肩膀的柔光！」
> EN: "The light comes from the window on the left — light the brightest pearl first, then the blue turban highlight, then the soft glow on her shoulder!"

**成功台词**
> 「珍珠回来啦！少女的眼神好像更温柔了……我保证，这次真的没碰她的耳环！」
> EN: "The pearl is back! Her gaze looks even gentler now… I promise I really didn't touch her earring this time!"

**"画活过来"演出（约 5 秒）**
- 珍珠高光沿珠面缓慢移动（光泽转动）；少女面部与头巾做 ≤1.5° 轻微视差；头巾织物有细微光泽流动。
- 画面整体亮度在 1.5s 内恢复到标准曝光；暖光扫过；证书飞出。

**证书**：`cert.p4`「修复证书 No.04 · 珍珠的光」。

---

### 4.5 第 5 站 ·《神奈川冲浪里》（The Great Wave off Kanagawa）

- 作者：葛饰北斋（Katsushika Hokusai，1760–1849，逝世逾 100 年）
- 年代：1831 年前后（《富岳三十六景》之一）；使用 PD 浮世绘扫描。

**黄团的恶作剧（具体）**（任务指定示例）
黄团踩着一块明黄色冲浪板骑在大浪浪尖上，冲浪板头还画着歪歪的笑脸；浪尖泡沫里藏着 3 只迷你黄团（作为碎片涂鸦细节，不单独计数）；远处富士山的雪顶被戴了一顶黄团形状的小帽子。它冲浪掀起的浪把画冲散成 **3×3 共 9 块碎片**。中央浪头碎片上就是"黄团冲浪"的主恶作剧画面。

**谜题类型：归位拖拽（tile snap）**
- 网格：**3 列 × 3 行 = 9 块**（全游戏最多碎片，难度峰值但仍无失败）。
- 参数沿用 4.3：槽位剪影底图 + 网格；吸附半径默认 0.12m（3×3 单块更小，可调到 0.10m，见参数表）；吸附锁定 + 涂鸦愈合；碎片保持正向。
- 难度辅助：3×3 时，已锁定相邻碎片的拼缝处显示极淡的连续线条，帮助判断邻接关系；提示按钮可让一块碎片的正确槽位闪烁 1.5s（计一次提示）。

**提示文案**
> 「大浪把画冲成九块啦！踩冲浪板的我就在中间那块上——把每块都送回影子里，浪就会安静下来！」
> EN: "The big wave washed the painting into nine pieces! I'm the one surfing on the center tile — put every tile back into the outline and the wave will calm down!"

**成功台词**
> 「冲浪结束！浪还是北斋的浪，富士山也拿回了它的雪帽子……我只是路过的小黄团！」
> EN: "Surf's over! The wave is Hokusai's wave again and Fuji got its snow cap back… I'm just a little yellow blob passing through!"

**"画活过来"演出（约 6 秒）**
- 大浪 shader 层层推进：浪体缓慢起伏、泡沫沿浪尖流动、爪状浪花轻动；远处富士山雪顶微光；三艘船与船工轻微视差。
- 黄团冲浪板涂鸦在最后一块锁定时淡出；暖光扫过；证书飞出。

**证书**：`cert.p5`「修复证书 No.05 · 浪尖的归途」。

---

### 4.6 第 6 站 ·《维纳斯的诞生》（The Birth of Venus）（收官）

- 作者：桑德罗·波提切利（Sandro Botticelli，1445–1510，逝世逾 100 年）
- 年代：约 1485；乌菲齐美术馆（使用 PD 扫描）
- 站位：顺时针第 6 站（画廊尽头、正对中央入口轴线），作为收官主墙，画框略大（画宽约 1.8m），视点距画 2.6m。

**黄团的恶作剧（具体）**
黄团挤在维纳斯的大贝壳里、站在她旁边摆同款站姿，贝壳被压得微微下沉；空中飘落的玫瑰花瓣里混了 **2 只花瓣形状的迷你黄团**；西风神斗篷的褶皱里藏着 **1 只小黄团**；贝壳边缘还趴着 **1 只大黄团**（与维纳斯并排，最明显）。合计 **4 个目标**：贝壳大黄团 ×1、花瓣黄团 ×2、斗篷黄团 ×1。

**谜题类型：找黄团（收官找物，目标更小、遮挡更多）**
- 目标数：**4**；迷你目标碰撞半径 0.08m（屏幕 ≥44px）；首个贝壳大黄团给一次强引导脉冲。
- 其余规则同 4.1。

**提示文案**
> 「最后一幅啦！我躲在贝壳里、玫瑰花瓣里，还有西风的斗篷里——维纳斯的贝壳可是我最喜欢的座位！」
> EN: "Last one! I'm hiding in the shell, among the rose petals and in the west wind's cloak — Venus's shell is my favorite seat!"

**成功台词（通关台词）**
> 「六幅名画全部修复！原来你才是真正的修复大师——证书墙集齐啦，黄团给你鞠躬！」
> EN: "All six masterpieces restored! You're the real master restorer — the certificate wall is complete, and Blob bows to you!"

**"画活过来"演出 + 通关仪式（约 8 秒，全游戏最强演出）**
1. 画作层（6s）：维纳斯长发与披风随微风 shader 轻摆；玫瑰花瓣持续飘落；海面波光与贝壳轻微起伏；时序与前几幅一致的光扫。
2. 通关仪式（接 2s）：画廊全场暖金灯光依次亮起（6 站射灯联动），六幅画同时各扫一次光；黄团戴上一顶迷你白色修复师小帽，做 celebrate 动画（跳跃 + 旋转 + 黄色星屑）；颁发**金色特殊证书 No.06**；自动打开修复档案面板，证书墙 6 张卡全部点亮，地图上 6 站显示三星；弹出「首席修复师」称号卡。
3. 仪式后回到画廊自由漫游：可重玩任意画刷星、查看证书、继续闲逛；黄团在中央长凳旁待命，随时可再互动。

**证书**：`cert.p6`（金色边框特殊卡）「修复证书 No.06 · 维纳斯的海风」+ `cert.all`「首席修复师 · 六画全复」。

### 4.7 六幅画总览

| 站 | 画作 | 谜题类型 | 目标/块数 | 序列长度 | 预期时长 | 提示 key | 成功 key |
|---|---|---|---|---|---|---|---|
| 1 | 蒙娜丽莎 | 找黄团 | 5 | — | 2.5–3.5 min | `hint.p1` | `success.p1` |
| 2 | 星月夜 | 顺序点亮 | 5 光点 | 5 | 3–4 min | `hint.p2` | `success.p2` |
| 3 | 呐喊 | 归位 2×3 | 6 块 | — | 2.5–3.5 min | `hint.p3` | `success.p3` |
| 4 | 戴珍珠耳环的少女 | 顺序点亮 | 3 光点 | 3 | 2–3 min | `hint.p4` | `success.p4` |
| 5 | 神奈川冲浪里 | 归位 3×3 | 9 块 | — | 3–4 min | `hint.p5` | `success.p5` |
| 6 | 维纳斯的诞生 | 找黄团 | 4 | — | 3–4 min | `hint.p6` | `success.p6` |

难度曲线：P1 教学（大目标强引导）→ P2 学顺序（长序列但路径可视化）→ P3 学拖拽（少块、大格）→ P4 短序列巩固 → P5 拖拽峰值（9 块）→ P6 找物收官（小目标 + 演出）。

---

## 5. 谜题规则与参数（可调参数表）

所有数值集中在 `game.config.ts`，QA 与调优只改配置不改逻辑。

### 5.1 通用确认与凝视

| 参数 | 默认值 | 可调范围 | 说明 |
|---|---|---|---|
| `gaze.dwellMs` | 600 | 400 / 600 / 800 / 1000（设置项） | 视线在目标上连续停留达到该时长即确认；进度环同步填充 |
| `gaze.leaveDecayMs` | 300 | 150–600 | 视线离开目标后，停留进度在该时长内衰减归零 |
| `gaze.reticleSizePx` | 24 | 20–36 | 准星直径；悬停可交互目标时放大到 32 并变色 |
| `input.confirm` | 凝视完成 / 扳机 / 捏合 / 鼠标左键 / 空格 | — | 四种确认方式等价，任何一种都可完成全部谜题 |
| `target.minScreenPx` | 48 | 40–64 | 可交互目标屏幕投影最小尺寸（保证 60dp 级命中） |
| `target.hitPadding` | 0.02m | 0–0.05m | 碰撞球在视觉尺寸外的额外命中容差 |

### 5.2 找黄团

| 参数 | 默认值 | 说明 |
|---|---|---|
| `find.targetsPerPainting` | P1=5, P6=4 | 见第 4 节 |
| `find.bigRadiusM` | 0.11 | 大目标碰撞半径（世界米） |
| `find.miniRadiusM` | 0.085 | 迷你目标碰撞半径 |
| `find.collectAnimMs` | 450 | 收缩 + 星粒 + 音效 |
| `find.guidedTargets` | 前 2 个（P1）/ 第 1 个（P6） | 开局强引导脉冲，不计提示 |
| `find.missFeedback` | 空白处点击仅一圈柔和波纹 | 无错误音、无惩罚 |

### 5.3 归位拖拽

| 参数 | 默认值 | 说明 |
|---|---|---|
| `tile.grids` | P3 = 2×3（6 块）；P5 = 3×3（9 块） | 仅使用 2×3 或 3×3 |
| `tile.snapRadiusM` | 0.12（3×3 可降至 0.10） | 碎片中心距正确槽位小于该值即吸附 |
| `tile.snapAngularDeg` | 3° | 2.4m 视距下与 0.12m 等价的角度兜底 |
| `tile.snapDesktopPx` | 80 | 桌面屏幕空间吸附兜底半径 |
| `tile.snapAnimMs` | 120 | 吸附 lerp 时长，ease-out |
| `tile.rotationEnabled` | false（v1） | 碎片保持正向；旋转打乱列为 v1.1 可选难度 |
| `tile.dragPlaneOffsetM` | ±0.10 | 拖拽深度跟随范围（画平面前后） |
| `tile.lockHapticMs` | 20 | 控制器吸附震动 |
| `tile.wrongDropBehavior` | 停在释放位置 | 不吸附、不回弹、无惩罚 |
| `tile.slotGhostOpacity` | 0.25 | 槽位剪影底图透明度 |

### 5.4 顺序点亮

| 参数 | 默认值 | 说明 |
|---|---|---|
| `seq.length` | P2=5，P4=3 | 全局允许范围 **3–5** |
| `seq.targetRadiusM` | 0.08 | 光点碰撞半径 |
| `seq.correctLightMs` | 350 | 点亮动画 |
| `seq.wrongShakeMs` | 300 | 错误轻晃（琥珀色，非红色警报） |
| `seq.wrongResetProgress` | false | 错误不重置已完成序列 |
| `seq.hintPulseMs` | 1000 | 错误后自动指向下一目标的脉冲（计提示） |
| `seq.scaleNotes` | 五声音阶 | P2 五步 C4 D4 E4 G4 A4；P4 三步 E4 G4 C5 |

### 5.5 完成与演出

| 参数 | 默认值 | 说明 |
|---|---|---|
| `complete.inputLockMs` | 500 | 完成判定后锁定输入，防止误触 |
| `cinematic.durationMs` | 5000–8000 | 各画见第 4 节；减动效模式压缩到 2.5–3s |
| `certificate.delayMs` | 演出结束前 1000 | 证书卡飞出 |
| `transition.fadeMs` | 250 | 传送/面板切换白光淡入淡出 |

---

## 6. 提示系统

提示分三层，**教学引导不计分，具体提示计入星级**（见第 7 节）。

1. **情境教学引导（不计分）**：首 60 秒脚本与每幅画前 1–2 个目标的强脉冲、黄团气泡台词、地面传送环。只在新玩家首次进入对应画时播放；`tutorialDone` 后可在设置中重播。
2. **闲置探头提示（计 1 次 `hintsUsed`）**：
   - 触发条件：距上次**有效操作**（成功收集/吸附/点亮/拖拽释放/界面确认）满 **20 秒**无交互。
   - 表现：黄团从画框边缘或面板角落 `peek`（先露头顶翘毛与圆点眼，再探出半身，0.4s ease-out），播放该画固定提示台词（`hint.p1..p6`，带字幕与合成 chirp），并对"下一个未完成目标"播放 1.2s 青色高亮脉冲 + 方向小箭头。
   - 触发后闲置计时重置；若玩家继续无操作，每 20s 可再次触发，提示强度递增（第二次起目标圈出并放大 1.15 倍）。
3. **主动提示按钮（计 1 次 `hintsUsed`）**：HUD 灯泡按钮（60dp 命中区，快捷键 `H`），随时可用，效果同第 2 层；归位谜题中提示会闪烁一块待归位碎片的正确槽位 1.5s。
4. **卡住兜底（不额外计分）**：同一目标连续 2 次错误确认，或同一碎片连续 3 次放错，自动播放一次第 3 层强引导（该次若由主动/闲置提示已计数则不重复计）。

提示永远不直接替玩家完成动作；不设提示次数上限。

---

## 7. 评分与星级

- 每幅画修复后必发证书，证书上显示星级、用时、日期。
- 星级仅由该画 `hintsUsed`（主动提示 + 闲置/兜底给出的具体目标提示次数）决定：

| 星级 | 条件 | 含义 |
|---|---|---|
| ★★★ | `hintsUsed == 0` | 独立修复 |
| ★★ | `hintsUsed == 1` | 接受过一次提示 |
| ★ | `hintsUsed >= 2` | 黄团多次帮忙，依然完成 |

- 记录但不影响星级的数据：`durationMs`（修复用时）、`wrongAttempts`（错误确认/放错次数）、`dwellUsedRatio`（凝视确认占比，供无障碍分析）。
- 总星数 6–18，显示在画廊地图与档案面板；集齐 6 张证书即通关，获得「首席修复师」称号卡（与星数无关，保证任何玩家都能通关）。
- **无失败状态**：没有倒计时、生命值、分数惩罚、Game Over；错误输入只有温和反馈。重玩已修复画作可刷新星级与最佳用时（保留历史最佳星）。

---

## 8. 吉祥物设计表：黄团（Blob）

### 8.1 角色定位与原创性

黄团是游戏的恶作剧者、引导者与情绪伙伴。设计为**完全原创**的黄色软团子：无角、无翅膀、无鳞片、无龙/兽特征、无任何现有卡通角色的标志性元素；**严禁使用"奶龙/奶蛙"或任何已有角色的名称、造型与梗**。它的叙事动机是"调皮但喜欢名画"，恶作剧后会得意、会被修复效果惊艳、会真心夸奖玩家。

### 8.2 形状与比例

以身体总高 `H = 1.0` 为基准（不含头顶翘毛）：

| 部位 | 比例/尺寸 | 描述 |
|---|---|---|
| 身体轮廓 | 宽 0.92H × 高 0.86H | 圆润的布丁/麻薯形，顶部圆弧，底部为柔软波浪边（3 个浅波峰），挤压时底部变扁 |
| 头顶翘毛 | 高 0.18H | 一根向右弯的小卷毛（签名特征），随动画摆动 |
| 眼睛 | 单眼直径 0.10H，间距 0.26H，位于身体上 1/3 | 深棕黑圆点 + 右上白色高光点（直径 0.03H） |
| 嘴 | 宽 0.16H，位于眼下方 0.16H | 默认小弧线微笑；大笑时张开为小圆/椭圆（深棕 `#7A4E12`） |
| 腮红 | 直径 0.12H，位于眼外下方 | 暖粉，35% 不透明度 |
| 短圆手 | 长 0.22H、粗 0.14H | 身体两侧的小软柱，可举起比耶/指向/挥手 |
| 脚 | 无独立脚 | 靠底部波浪边与 squash-stretch 表现移动 |
| 世界尺度 | 画廊中高约 0.42m；UI 头像 120dp；气泡旁小图标 48dp | 站在画框沿/面板角/地面时比例一致 |

### 8.3 色板（含 hex）

| 用途 | 色值 |
|---|---|
| 主体黄（主色） | `#FFD23F` |
| 暗部/底边/手 | `#F0B429` |
| 肚皮/顶部高光 | `#FFE89A` |
| 翘毛 | `#F7C02E` |
| 眼睛 | `#33281C`（暖近黑，不用纯黑） |
| 眼睛高光 | `#FFFFFF` |
| 嘴/线条 | `#7A4E12` |
| 腮红 | `#FF9E8A`（alpha 0.35） |
| 引导环/交互青 | `#2E7D7B` |
| 奖励金（星/证书） | `#F5A623` |

材质表现：哑光软胶/麻薯质感，roughness 0.6，极轻的次表面感（用渐变 + 边缘暖色 fresnel 近似，不用昂贵 SSS）；无描边或仅 1px `#E0A81E` 30% 透明度的柔边。

### 8.4 动画状态表

所有动画遵循 squash-and-stretch；减动效模式下幅度降至 30%、频率减半（见第 15 节）。

| 状态 | 触发 | 动作规格 | 时长/循环 | 音效 |
|---|---|---|---|---|
| `idle` 待机 | 默认 | 呼吸缩放 scaleY 1.0↔1.03、scaleX 反向；每 3–5s 眨眼一次（眼高压缩 90ms）；翘毛轻摆 | 循环 2.4s | 偶发极轻 `idle_blip`（概率 10%/10s） |
| `peek` 探头 | 提示触发 | 从画框/面板边缘先露翘毛与眼（0.2s），再探出半身（0.2s ease-out），眼睛看向目标 | 0.4s 入 + 保持 + 0.3s 回 | `peek_boop` |
| `giggle` 偷笑/笑 | 收集成功、恶作剧亮相 | 身体快速 squash（0.92/1.08）2–3 次小弹跳；嘴张开；手捂嘴或举起 | 0.9s | `giggle`（3–4 个上行短音） |
| `run` 小跑 | 画廊内移动（开场跑向玩家、转场） | waddle：身体倾斜 ±8° 左右交替，底部波浪挤压，两只短手前后摆动，每步一次轻 squash | 循环 0.45s/步 | 软噗脚步声（合成） |
| `point` 指向 | 提示/引导 | 一只手伸出指向目标，身体微倾，翘毛定向 | 保持至提示结束 | `hint_chime` |
| `celebrate` 庆祝 | 单画完成、通关 | 连续跳跃 3 次（起跳拉伸 1.15、落地压扁 0.85），空中旋转 360°；金色星屑粒子；通关时戴白色迷你修复师帽 | 单画 2.5s；通关循环 4s | `celebrate_arpeggio` |
| `oops` 软窘 | 错误操作 | 身体缩一下（scale 0.9），眼睛变圆点放大，嘴成小"o"，头顶翘毛下垂 | 0.6s | `error_soft`（温和下行音，非警报） |
| `wave` 挥手 | 标题、告别 | 一只手左右摆动 3 次，身体轻晃 | 1.2s | `peek_boop` |

### 8.5 声音"嗓音"：Web Audio 合成 chirps

黄团**没有真人配音**，所有"说话"= 字幕文本 + 程序化合成的可爱啾鸣（Web Audio API，运行时生成，零音频资产、零语言依赖）。基础音色：正弦/三角波 + 快速音高包络 + 轻微颤音，经低通（截止 2400Hz）与 0.15s 指数衰减包络。

| 音效 key | 合成参数 | 用途 |
|---|---|---|
| `blob.idle` | 正弦 520Hz，60ms，gain 0.04 | 待机偶发 |
| `blob.peek` | 三角波 480→720Hz 滑音，120ms | 探头 |
| `blob.giggle` | 4 音符 620/760/680/880Hz，每音 70ms、间隔 50ms，正弦 + 轻微 vibrato | 笑 |
| `blob.hint` | 两音 660→880Hz，各 90ms | 提示 |
| `blob.oops` | 三角波 300→240Hz，150ms，gain 0.06 | 错误（柔和） |
| `blob.celebrate` | C5-E5-G5-C6 琶音（523/659/784/1047），钟形衰减 0.5s | 庆祝 |
| `blob.pop` | 正弦 800→1200Hz，120ms + 短噪声 tick | 收集目标 |
| `blob.step` | 200Hz 正弦 40ms + 低通噪声 | 小跑脚步 |

所有黄团台词在 UI 中始终显示字幕（字幕开关默认开，见第 12、15 节）。

---

## 9. 美术方向（Art Direction）

### 9.1 关键词与参考气质

明亮、安静、温暖、留白充足、博物馆级可信；俏皮只出现在黄团与恶作剧层，画廊本体始终庄重。参考气质：白天的美术馆白盒子空间 + 暖光射灯 + 浅木与水磨石；UI 参考现代博物馆 App 的白色玻璃卡片（克制、无描边、大留白）。**明确禁止**：黑色粗边框、高饱和 AI 式紫蓝渐变、霓虹赛博风、卡通描边场景、廉价粒子满屏。

### 9.2 画廊空间

- 平面：**圆形展厅，内径 12m（半径 6m），墙高 4.2m**；6 个画站位沿圆周每 60° 一个，顺时针编号 1–6；第 6 站位于入口轴线对侧主墙。
- 每站配置：画作 + 细边画框（浅橡木 `#C9A876` 或哑光暖白，框宽 6–8cm）+ 白色卡纸衬边 + 墙面铭牌（作品名中/英、作者、年代，14–16sp 深暖灰）+ 顶部射灯轨道。
- 地面：浅色水磨石/微水泥 PBR（CC0，如 ambientCG 的 Terrazzo/Concrete 系列），roughness 0.35、带轻微清漆反射；用烘焙反射探针 + 环境 IBL 表现柔和反光，不做实时平面反射。
- 墙面：暖白哑光乳胶漆 `#F6F1E7`，roughness 0.9；墙脚浅木踢脚线。
- 天花：白色格栅 + 隐藏灯带 + 6 组射灯轨道；中央圆形浅木长凳（直径 2.2m）+ 2 盆 CC0 绿植（龟背竹/橄榄树类，低面数 + 贴图）。
- 氛围道具（少量、低面数、CC0）：导览台、长椅、绿植、墙上的小型导览图标；不堆杂物。
- 导航：每站地面有圆形嵌入式地灯环（未修复=暖白呼吸；已修复=青色常亮 + 星数小标）；传送时环亮起。

### 9.3 画廊色板

| 角色 | hex | 用途 |
|---|---|---|
| 画廊暖白（墙） | `#F6F1E7` | 墙面主色 |
| 面板白 | `#FFFFFF`（玻璃态 72% 不透明） | UI 面板 |
| 暖白底（场景） | `#F8F4EC` | 天花/大面积底色 |
| 浅木 | `#C9A876` | 画框、长凳、踢脚线 |
| 文字主色 | `#2E2A24`（暖近黑，禁纯黑） | 标题/正文 |
| 文字次色 | `#6B6256` | 辅助说明/铭牌 |
| 交互青（主强调） | `#2E7D7B` | 引导环、主按钮、选中态 |
| 交互青浅 | `#DCEBE9` | 选中底/标签底 |
| 黄团黄 | `#FFD23F` | 角色、进度、欢乐强调 |
| 成功绿 | `#4C9A6A` | 完成/对勾 |
| 提示琥珀 | `#E8912D` | 提示/错误轻反馈（配图标，不单靠颜色） |
| 色觉安全蓝 | `#0072B2` | 色觉安全高亮备选（Okabe-Ito） |
| 色觉安全橙 | `#E69F00` | 色觉安全状态色 |

### 9.4 灯光 rig 与色调映射

每站灯光 rig（共 6 套，运行时只启用当前站 + 全局光，见第 16 节）：

| 灯 | 类型 | 颜色 | 参数 | 阴影 |
|---|---|---|---|---|
| 全局半球光 | HemisphereLight | 天空 `#FFF4E0` / 地面 `#C9B89E` | 强度 0.55 | 无 |
| 全局 IBL | PMREM 从 CC0 柔和室内/天光 HDRI（Poly Haven CC0） | 中性暖白 | envMapIntensity 0.35 | 无 |
| 每站主射灯（key） | SpotLight | `#FFE2B0` 暖 | 距画约 3.2m；angle 0.42 rad（≈24°）；penumbra 0.7；decay 2；强度约为环境光 3–4 倍（按物理单位在实现时标定） | **开启软阴影**：PCFSoft，mapSize 1024，bias -0.0005，normalBias 0.02，radius 4；仅当前站 key 灯投影 |
| 每站补射灯（fill） | SpotLight | `#FFF1DC` | 强度为主灯 40%；angle 0.6；penumbra 1.0 | 无阴影 |
| 天花环境灯 | 若干 Point/Rect 近似（或烘焙） | `#FFF6E8` | 低强度，仅画廊漫游态启用 2–3 盏 | 无 |

- 基础光照（墙、地、天花、家具）使用**烘焙 lightmap**（1024–2048 贴图，按站点分块）+ 上述动态灯只作用于画作与黄团，保证移动端帧率。
- 色调映射：**ACESFilmicToneMapping，exposure = 1.05**（允许在 0.95–1.15 间按设备校准）；输出 `SRGBColorSpace`。
- 不使用全屏 Bloom/SSAO/实时反射；发光效果用 emissive 贴图 + 精灵光晕 + 轻量粒子实现。
- 阴影柔化靠 PCFSoft + 大 penumbra + 烘焙接触阴影（画框下、长凳下贴 CC0 软阴影贴片）。

### 9.5 UI 视觉规范：白色液态玻璃

- 面板材质：`rgba(255,255,255,0.72)` 底色 + 背景模糊（XR 内用圆角 SDF 玻璃材质：半透明 + 细微噪声 + 顶部 1px 内高光 `rgba(255,255,255,0.9)` + 边缘 1px `rgba(46,42,36,0.08)` 柔描边）；圆角 **28dp**（小卡片 20dp，按钮 999dp 胶囊或 16dp）。
- 投影：`0 12dp 40dp rgba(74,58,32,0.14)`，单层柔和投影；面板出现用 180ms ease-out 上浮 + 淡入。
- **硬性禁令**：不使用黑色/深色 1–2px 描边；不使用纯黑文字与纯黑背景；不使用高饱和渐变与霓虹光；按钮不用立体厚边框。
- 主按钮：交互青 `#2E7D7B` 实底 + 白字，高 64dp，圆角 16dp，按下时 scale 0.97 + 亮度 -4%；次按钮：白底 72% + 暖灰文字 + 柔边。
- 所有可交互元素命中区 **≥ 60×60dp**（视觉图标可 40–48dp，命中热区外扩）；间距网格 8dp（常用 12/16/24）。
- 焦点态：2dp 青色外环 + 0.12s 淡入；凝视悬停时目标与按钮有放大 1.06 + 进度环。

### 9.6 字体与字号

- 中文：`"PingFang SC", "Noto Sans SC", "Source Han Sans SC", sans-serif`；画作标题/证书标题用衬线 `"Noto Serif SC", "Songti SC", serif`（仅子集化加载标题用字，控制字体体积 < 1MB）。
- 英文：`"Inter", "Helvetica Neue", Arial, sans-serif`（Inter 子集化或系统字体兜底）。
- 字号阶梯（sp/dp，XR 世界面板按 1dp ≈ 0.0016m 在 1.8m 面板距离标定，保证角分辨率 ≥ 与手机 18sp 等效）：

| 样式 | 字号/字重/行高 | 用途 |
|---|---|---|
| Display | 34sp / 600 / 1.3 | 标题画面馆名、通关称号 |
| H1 | 32sp / 600 / 1.3 | 面板大标题、证书标题 |
| H2 | 26sp / 600 / 1.35 | 面板标题、画作名 |
| H3 | 20sp / 600 / 1.4 | 卡片标题、按钮文字 |
| Body | 18sp / 400 / 1.55 | 正文、气泡台词 |
| Caption | 14sp / 400 / 1.45 | 铭牌、辅助说明（最小字号） |
| Button | 20sp / 600 | 主/次按钮 |
| 气泡台词 | 19sp / 500 / 1.5 | 黄团字幕 |

- 正文与背景对比度 ≥ 4.5:1（`#2E2A24` on `#FFFFFF` 约 12:1；`#6B6256` on 玻璃白约 5.2:1，达标）。
- 设置提供字号缩放 1.0 / 1.15 / 1.3。

### 9.7 图标与插画

- 图标统一 24px 网格、2px 圆角线帽线性图标（自绘 SVG/矢量）：灯泡（提示）、地图、证书/奖章、齿轮、语言、音量、字幕、返回、暂停、转向箭头、星星。
- 黄团与所有 meme 贴纸为矢量/Spine 式骨骼或程序化骨骼动画（Three.js 中用分组 + squash 缩放实现，不依赖重型骨骼）。
- 画作素材：6 幅 PD 高清图，统一做色彩校准（以馆藏官方 PD 扫描为准），导入为 KTX2/ASTC 压缩纹理；meme 编辑层（黄团贴纸、涂鸦、光点、碎片遮罩）以独立透明图层/贴图叠加，便于"修复淡出"与 i18n。

---

## 10. 相机与舒适度（Camera & Comfort）

### 10.1 默认坐姿方案

- 相机高度固定 **1.50m**（坐姿眼高；提供"校准眼高"设置，范围 1.2–1.7m，默认取设备/用户配置）。
- 每站有**固定坐姿视点**：位于画前 2.4m（P6 为 2.6m）、画心正对；进入站点用传送淡入落到该视点，玩家可在小范围内用头部自由环视（±30° 以内舒适区，超出不限制但不自动转）。
- 画廊中央视点：位于圆心偏入口 1m，可环视全厅。
- **无头部晃动、无走路摆动、无强制相机运动**；复活演出的视差是画内 shader 层运动，不移动相机。

### 10.2 移动与转向

| 操作 | 默认 | 选项 |
|---|---|---|
| 站点移动 | **传送（teleport）**：在画廊地图点选 1–6 站，或注视地面传送环 dwell/确认；0.25s 白光淡入淡出后落在该站坐姿视点 | 传送瞬间可配 0.15–0.4s 淡入 |
| 转向 | **snap turn 30°**：手柄摇杆左右、键盘 ←/→ 或 A/D、手势模式下边缘转向按钮/凝视 | 可选 15° / 30° / 45°；转向瞬时完成，转向时给 80ms 边缘暗角（可选） |
| 平滑移动 | **默认关闭，不提供默认平滑 locomotion** | 设置中可开启"平滑平移"（仅桌面/高级用户，带速度上限 1.2m/s 与视野暗角），VR 默认禁用 |
| 传送反馈 | 传送前目标环高亮 + 落点预览；传送中白场；无位移加速度 | — |

### 10.3 舒适保护

- 所有旋转为 snap（无连续旋转加速度）；任何镜头过渡都有淡入淡出或 ≤200ms 快速切换。
- 传送/转场期间隐藏快速运动粒子；复活演出的镜头不动。
- 提供"减动效"总开关（见第 15 节）：关闭视差漂移、压缩演出、降低 squash 幅度、关闭光扫以外的运动。
- 帧率保障：任何情况下优先保 72fps；若设备持续掉帧，自动降低渲染分辨率（见第 16 节自适应）。
- 坐姿友好：所有面板与交互目标在坐姿可达视野内（垂直视角 -20°～+25°），不需要抬手过肩或弯腰。

---

## 11. 输入映射表

所有输入抽象为统一动作集：`Confirm`、`Back`、`Hint`、`Map`、`Archive`、`Pause`、`TurnLeft/Right`、`StationSelect(n)`、`DragBegin/Move/End`、`LanguageToggle`。

### 11.1 桌面（鼠标 + 键盘，浏览器 QA/试玩）

| 动作 | 鼠标 | 键盘 |
|---|---|---|
| 指针/视线射线 | 鼠标移动（射线从鼠标位置经相机发出；准星跟随） | — |
| 确认/选择/捏合 | 鼠标左键单击；悬停目标停留 600ms 同样触发 | `Space` / `Enter` 确认当前高亮 |
| 拖拽碎片 | 左键按住碎片拖动，松开释放 | — |
| 环视 | 右键按住拖动旋转视角（限 ±45°）；或鼠标移到屏幕边缘? 不采用 | — |
| Snap 转向 | 屏幕左右边缘转向按钮（点击，60dp） | `←`/`→` 或 `A`/`D`（30°） |
| 直达站点 | 地图面板点选；地面环点击 | `1`–`6` 直达对应站（画廊态） |
| 打开/关闭画廊地图 | HUD 地图按钮 | `M` |
| 打开/关闭修复档案（证书墙） | HUD 档案按钮 | `C` |
| 使用提示 | HUD 灯泡按钮 | `H` |
| 返回/关闭面板 | 面板关闭按钮 | `Esc`（关闭面板；谜题中打开暂停） |
| 暂停/设置 | 右上角设置按钮 | `P` 或 `Esc`（谜题中） |
| 切换语言 | 标题/设置中 EN/中 按钮 | `L` |
| 重置当前谜题 | 暂停菜单「重新修复本幅」（二次确认） | `R`（暂停菜单内） |
| 全屏 | 浏览器全屏按钮 | `F` |

桌面端同样支持凝视 dwell（用鼠标悬停模拟），方便在无 VR 时验收 gaze 逻辑。

### 11.2 WebXR 手柄（PICO 控制器）

| 动作 | 手柄输入 |
|---|---|
| 射线/指向 | 手柄指向（始终显示细射线 + 端点准星；悬停目标高亮） |
| 确认/选择 | `Trigger` 扳机按下（等价捏合） |
| 抓取/拖拽碎片 | 射线指向碎片后按住 `Trigger` 拖动；也支持手柄靠近碎片时 `Grip` 直接抓取 |
| 吸附反馈 | 锁定瞬间手柄震动 20ms；收集目标震动 15ms；通关庆祝 40ms |
| Snap 转向 | 摇杆左/右拨动（30°，两次拨动间隔 ≥180ms 防连发） |
| 传送选站 | 射线指向地面传送环/地图站点 → `Trigger`；或摇杆上推传送至当前高亮站 |
| 画廊地图 | 左手 `X` / 右手 `A`（主菜单键旁的面部键）切换地图面板 |
| 修复档案 | 左手 `Y` / 右手 `B` 切换证书墙 |
| 暂停/设置 | 手柄 `Menu` 键 |
| 返回 | 面板内返回按钮（射线 + Trigger）；或 `Menu` 关闭最上层面板 |

### 11.3 WebXR 手势（PICO 手部追踪）

| 动作 | 手势 |
|---|---|
| 手部射线 | 食指伸直指向，射线从食指/掌根发出（无手柄时自动启用） |
| 确认/选择 | 拇指与食指捏合（pinch）；捏合阈值与去抖按 WebXR hand input 标准 |
| 拖拽碎片 | 捏合抓住碎片并移动手；碎片沿画前平面跟随；松开捏合释放 |
| 凝视确认 | 头部射线 dwell 600ms 可独立完成全部操作（手势不可用时的兜底） |
| Snap 转向 | 视野左右边缘悬浮转向按钮（凝视 dwell 或捏合点击）；或在地图面板选站传送 |
| 地图/档案/提示 | 世界空间 HUD 按钮，捏合或凝视确认 |
| 手势可用性 | 检测到手部追踪丢失 >2s 时，自动提示"请举起手或使用手柄"，并保留 gaze 操作 |

### 11.4 凝视（头部射线 / Gaze-only）

| 动作 | 方式 |
|---|---|
| 指向 | 头部射线中心准星（与手柄/手射线共存时，最近交互源优先；纯 gaze 模式以头射线为准） |
| 确认 | 在目标上连续停留 `gaze.dwellMs`（默认 600ms，可调 400–1000），进度环填满即触发；也可随时用扳机/捏合/点击立即确认 |
| 拖拽 | gaze 模式下：凝视碎片 dwell 抓住 → 移动头部/视线移动碎片（碎片跟随注视点在画平面的投影）→ 再次 dwell 或按确认释放；该模式为无障碍兜底，默认推荐手柄/手 |
| 转向/传送/面板 | 全部有 60dp 凝视可点按钮与地图站点环，gaze 可完整通关 |

输入优先级与防误触：同一帧多输入源时，以"当前正在拖拽的源"为准；dwell 进度环与点击确认不重复触发（确认后目标进入 450ms 收集动画并禁用）。

---

## 12. 音频设计（Audio）

### 12.1 总体

- 音频引擎：Web Audio API；主总线 `master` → `sfxBus` / `ambienceBus` / `musicBus`；所有音量可在设置独立调节（0–100），默认主音量 0.8、音效 0.9、环境 0.5、音乐 0.4。
- 黄团嗓音全部实时合成（第 8.5 节）；UI/谜题音效以合成 + CC0 采样混合；环境与音乐使用 CC0 素材（Kenney、OpenGameArt、Freesound 中明确 CC0 的条目、Pixabay 免费许可需逐条记录），许可清单随根目录 `ASSET_CREDITS.md`（机器可读台账 `web/art/CREDITS.json`）维护。
- 音频在首次用户手势（点击开始）后初始化 `AudioContext`，符合浏览器自动播放策略；XR 会话结束/暂停时挂起上下文。

### 12.2 音频事件表

| 事件 | 声音设计 | 来源 | 总线 |
|---|---|---|---|
| 画廊环境底噪 | 极轻的展厅空间感：柔和空调底噪（低通棕噪，-24dB）+ 偶尔远处脚步声/衣料声（稀疏随机，30–60s 一次） | CC0 采样 + 合成 | ambience |
| 背景音乐 | 缓慢五声音阶软垫（钢琴/钢片琴 + 弦乐 pad，BPM 60，每 8 秒一个和弦变化），音量低，不抢反馈 | CC0 音乐或自合成 | music |
| UI 悬停 | 极轻 1200Hz 正弦 30ms，gain 0.03 | 合成 | sfx |
| UI 确认 | 880Hz 正弦 60ms + 1320Hz 泛音 | 合成 | sfx |
| 传送 | 柔和上行扫频 300→900Hz 250ms + 白噪淡入淡出 | 合成 | sfx |
| 收集黄团 | `blob.pop` + 五声音阶递增铃音（每幅收集数对应音高） | 合成 | sfx |
| 碎片吸附 | 木质"咔嗒"（短噪声脉冲 + 180Hz 正弦 80ms）+ 柔和共鸣 | CC0 木质采样 + 合成 | sfx |
| 顺序正确 | 钟琴单音（五声音阶，指数衰减 0.6s） | 合成 | sfx |
| 顺序错误 | `blob.oops` 柔和下行，不用刺耳蜂鸣 | 合成 | sfx |
| 提示出现 | `blob.hint` + 轻铃 | 合成 | sfx |
| 修复完成 | 上行琶音 + 温暖和弦铺底 2s | 合成 | sfx/music |
| 复活演出 | 光扫"沙沙"上行 + 画内环境声（海浪/风/星空氛围按画切换，3–6s 淡入淡出） | CC0（海浪、风、鸟鸣等按画） | ambience |
| 证书发放 | 纸张/卡片轻响 + 证书主题琶音 | CC0 + 合成 | sfx |
| 通关 | 完整五声庆典旋律 4s + 黄团 `blob.celebrate` + 画廊环境轻掌声?（不用掌声，用铃音） | 合成 | sfx/music |
| 黄团台词 | 第 8.5 节 chirp + 字幕；不做真人语音 | 合成 | sfx |

### 12.3 音频技术预算

- 同时发声声部 ≤ 16；一次性短音用池化；环境循环采样 ≤ 4 条；音频资产总量 < 8MB（OGG/AAC）。
- 所有音效提供视觉等价反馈（字幕、进度环、粒子、震动），保证静音/听障可玩。

---

## 13. 存档数据（Save Data）

### 13.1 存储方案

- 主存储：IndexedDB（数据库 `meme-museum`，对象仓 `save`，单条 key `save-v1`）；`localStorage` 作为不可用时的降级（key `meme-museum:save-v1`，JSON 序列化）。
- 写入时机：每次谜题状态变化（收集/吸附/点亮/提示）、设置变更、站点切换、证书发放、页面 `visibilitychange` 隐藏、`beforeunload`、XR 会话结束时立即写入；另有每 5s 节流自动保存。
- 存档带 `schemaVersion: 1` 与迁移函数；读取时按版本逐级迁移；损坏时备份原串到 `save-corrupt-<ts>` 并开新档，不崩溃。
- v1 仅本地存档，不做账号/云同步；设置中提供「导出存档 JSON / 导入存档」（文件下载/选择）作为可选功能。

### 13.2 存档结构（TypeScript 描述）

```ts
interface SaveData {
  schemaVersion: 1;
  createdAt: string;          // ISO 时间
  updatedAt: string;
  language: 'zh-CN' | 'en';
  settings: GameSettings;
  tutorial: {
    intro60sDone: boolean;   // 首 60 秒脚本是否完成
    guidedTargetsShown: Record<string, number>;
  };
  paintings: Record<PaintingId, PaintingProgress>;
  certificates: CertificateRecord[];
  stats: {
    totalPlayMs: number;
    sessions: number;
    totalHintsUsed: number;
    totalWrongAttempts: number;
    gazeConfirmRatio: number;
  };
  gallery: {
    lastStation: PaintingId | 'center';
    mapViewed: boolean;
    archiveViewed: boolean;
    allComplete: boolean;
    completedAt?: string;
  };
}

interface GameSettings {
  masterVolume: number;      // 0..1
  sfxVolume: number;
  ambienceVolume: number;
  musicVolume: number;
  subtitles: boolean;        // 默认 true
  reducedMotion: boolean;    // 默认 false；系统开启 prefers-reduced-motion 时默认 true
  highContrast: boolean;     // 默认 false
  textScale: 1 | 1.15 | 1.3;
  dwellMs: 400 | 600 | 800 | 1000; // 默认 600
  snapTurnDeg: 15 | 30 | 45; // 默认 30
  smoothLocomotion: boolean; // 默认 false
  haptics: boolean;          // 默认 true
  autoHintMs: 20000;         // 固定 20s，配置保留
}

interface PaintingProgress {
  status: 'locked' | 'available' | 'inProgress' | 'restored';
  puzzleState:
    | { kind: 'find'; found: string[] }
    | { kind: 'tiles'; lockedTiles: number[]; placements: Record<number, {x:number;y:number}> }
    | { kind: 'sequence'; step: number; lit: string[] };
  hintsUsed: number;
  wrongAttempts: number;
  bestStars: 0 | 1 | 2 | 3;
  bestDurationMs: number | null;
  lastDurationMs: number | null;
  restoredAt?: string;
  certificateId?: string;
}

interface CertificateRecord {
  id: 'cert.p1' | 'cert.p2' | 'cert.p3' | 'cert.p4' | 'cert.p5' | 'cert.p6' | 'cert.all';
  paintingId?: PaintingId;
  stars: 1 | 2 | 3;
  durationMs: number;
  issuedAt: string;
}
```

### 13.3 存档与流程关系

- 标题画面「继续修复」仅在存在有效存档时出现，直接进入画廊并高亮 `lastStation` 或第一个 `status != restored` 的站。
- 中途退出谜题：`puzzleState` 保存到最近一次有效操作；重新进入该画时从保存的进度继续（已收集目标/已锁定碎片/已点亮序列不丢失）。
- 重玩已修复画：进入"重玩模式"，谜题状态临时重置用于刷星；结算时若新星级高于 `bestStars` 则更新，证书墙保留最新最佳卡（历史可在证书详情看最佳用时）。
- 清除存档：设置 →「重置全部进度」需二次确认（输入确认或长按 2s），清除 IndexedDB/localStorage 并回到标题。

---

## 14. UI 字符串表（zh-CN / en，含 key）

> 本表是 i18n 唯一权威来源；代码与面板只引用 key。`{n}` 为插值。画作名、提示、台词在第 4 节有上下文，此处给标准译文。

| key | 简体中文 | English |
|---|---|---|
| `app.title` | 抽象名画馆 · 黄团修复师 | Meme Museum: Blob Restorer |
| `app.subtitle` | 六幅名画，等你修复 | Six masterpieces waiting to be restored |
| `lang.toggle` | EN | 中文 |
| `lang.zh` | 简体中文 | Simplified Chinese |
| `lang.en` | English | English |
| `menu.start` | 开始修复 | Start Restoring |
| `menu.continue` | 继续修复 | Continue |
| `menu.settings` | 设置 | Settings |
| `menu.quit` | 返回标题 | Back to Title |
| `common.back` | 返回 | Back |
| `common.close` | 关闭 | Close |
| `common.confirm` | 确认 | Confirm |
| `common.cancel` | 取消 | Cancel |
| `common.on` | 开 | On |
| `common.off` | 关 | Off |
| `common.reset` | 重置 | Reset |
| `common.replay` | 再玩一次 | Play Again |
| `common.next` | 下一幅 | Next Painting |
| `common.loading` | 正在布置画廊… | Preparing the gallery… |
| `common.loading.slow` | 加载较慢，请稍候 | Loading is taking longer… |
| `settings.title` | 设置 | Settings |
| `settings.language` | 语言 / Language | Language |
| `settings.volume.master` | 主音量 | Master Volume |
| `settings.volume.sfx` | 音效 | Sound Effects |
| `settings.volume.ambience` | 环境声 | Ambience |
| `settings.volume.music` | 音乐 | Music |
| `settings.subtitles` | 黄团字幕 | Blob Subtitles |
| `settings.reducedMotion` | 减少动态效果 | Reduce Motion |
| `settings.highContrast` | 高对比高亮 | High-Contrast Highlights |
| `settings.textScale` | 文字大小 | Text Size |
| `settings.dwell` | 凝视确认时间 | Gaze Dwell Time |
| `settings.dwell.400` | 快（0.4 秒） | Fast (0.4s) |
| `settings.dwell.600` | 标准（0.6 秒） | Standard (0.6s) |
| `settings.dwell.800` | 慢（0.8 秒） | Slow (0.8s) |
| `settings.dwell.1000` | 很慢（1.0 秒） | Very Slow (1.0s) |
| `settings.snapTurn` | 转向角度 | Snap Turn Angle |
| `settings.smoothLocomotion` | 平滑移动（不推荐） | Smooth Locomotion (not recommended) |
| `settings.haptics` | 手柄震动 | Haptics |
| `settings.calibrateEye` | 校准坐姿眼高 | Calibrate Seated Eye Height |
| `settings.resetSave` | 清除全部进度 | Reset All Progress |
| `settings.resetSave.confirm` | 确定要清除所有证书与进度吗？此操作不可撤销。 | Clear all certificates and progress? This cannot be undone. |
| `settings.exportSave` | 导出存档 | Export Save |
| `settings.importSave` | 导入存档 | Import Save |
| `pause.title` | 暂停 | Paused |
| `pause.resume` | 继续修复 | Resume |
| `pause.restartPainting` | 重新修复本幅 | Restart This Painting |
| `pause.settings` | 设置 | Settings |
| `pause.toTitle` | 返回标题 | Back to Title |
| `gallery.title` | 圆形名画馆 | The Circular Gallery |
| `gallery.map` | 画廊地图 | Gallery Map |
| `gallery.archive` | 修复档案 / 证书墙 | Restoration Archive |
| `gallery.selectStation` | 选择展厅传送 | Choose a Station to Teleport |
| `gallery.goStation` | 前往 {name} | Go to {name} |
| `gallery.stationStatus.restored` | 已修复 | Restored |
| `gallery.stationStatus.available` | 待修复 | To Restore |
| `gallery.stationStatus.locked` | 未开放 | Locked |
| `gallery.progress` | 修复进度 {restored}/6 | Restoration {restored}/6 |
| `gallery.starsTotal` | 星星 {stars}/18 | Stars {stars}/18 |
| `gallery.hintLookAround` | 看看四周，选择一幅画开始 | Look around and choose a painting |
| `hud.objective.find` | 找到全部 {total} 只黄团 | Find all {total} Blobs |
| `hud.objective.tiles` | 把 {total} 块碎片拖回原位 | Drag all {total} tiles home |
| `hud.objective.sequence` | 按画中的顺序点亮 {total} 处细节 | Light {total} details in the painting's order |
| `hud.findProgress` | 黄团 {found}/{total} | Blobs {found}/{total} |
| `hud.tilesProgress` | 碎片 {locked}/{total} | Tiles {locked}/{total} |
| `hud.sequenceProgress` | 点亮 {step}/{total} | Lit {step}/{total} |
| `hud.hint` | 提示 | Hint |
| `hud.map` | 地图 | Map |
| `hud.archive` | 证书 | Certificates |
| `hud.pause` | 暂停 | Pause |
| `hud.dwellLabel` | 注视以确认 | Look to confirm |
| `hud.dragLabel` | 按住拖动碎片 | Hold and drag the tile |
| `hud.orderNext` | 下一个亮起来的是… | The next one to light is… |
| `p1.title` | 蒙娜丽莎 | Mona Lisa |
| `p1.author` | 列奥纳多·达·芬奇 · 约 1503–1519 | Leonardo da Vinci · c. 1503–1519 |
| `p2.title` | 星月夜 | The Starry Night |
| `p2.author` | 文森特·梵高 · 1889 | Vincent van Gogh · 1889 |
| `p3.title` | 呐喊 | The Scream |
| `p3.author` | 爱德华·蒙克 · 1893 | Edvard Munch · 1893 |
| `p4.title` | 戴珍珠耳环的少女 | Girl with a Pearl Earring |
| `p4.author` | 约翰内斯·维米尔 · 约 1665 | Johannes Vermeer · c. 1665 |
| `p5.title` | 神奈川冲浪里 | The Great Wave off Kanagawa |
| `p5.author` | 葛饰北斋 · 约 1831 | Katsushika Hokusai · c. 1831 |
| `p6.title` | 维纳斯的诞生 | The Birth of Venus |
| `p6.author` | 桑德罗·波提切利 · 约 1485 | Sandro Botticelli · c. 1485 |
| `blob.greeting` | 嘿嘿！名画都被我贴了小贴纸～帮它们恢复原样吧！ | Hehe! I put silly stickers on all the paintings~ Help me… I mean, help them look right again! |
| `blob.welcomeBack` | 你回来啦！今天想先修复哪一幅？ | You're back! Which painting shall we restore first? |
| `blob.giggle` | 嘻嘻嘻，被你找到啦！ | Heehee, you found me! |
| `blob.oops` | 哎呀，不是这个顺序/位置啦～ | Oops, not that order / spot~ |
| `blob.idleNudge` | 嗯……要不要我给你一点小提示？ | Hmm… want a little hint? |
| `hint.p1` | 我好像躲在她肩膀后面？桥洞、小河、小路和山顶上，也有我的小伙伴！ | I'm probably hiding behind her shoulder… my buddies are in the bridge, river, path and hilltop! |
| `hint.p2` | 顺着漩涡的圈圈走！从最中间的旋眼开始，一笔一笔往外转，月亮排在最后～ | Follow the swirl! Start at the center of the vortex, spiral outward stroke by stroke, the moon is last! |
| `hint.p3` | 我的呐喊声波把画震成六块啦……把碎片拖回淡淡的影子上，靠近了它们会自己吸住的！ | My shout shook the painting into six pieces! Drag tiles onto the faint outline; they snap when close! |
| `hint.p4` | 光从左边的窗户来哦——先点亮最亮的珍珠，再是头巾的蓝高光，最后是肩膀的柔光！ | Light comes from the left window — brightest pearl first, then the blue turban highlight, then the soft shoulder glow! |
| `hint.p5` | 大浪把画冲成九块啦！踩冲浪板的我就在中间那块上——把每块都送回影子里，浪就会安静下来！ | The wave washed it into nine pieces! Surfing me is on the center tile — return every tile to the outline and the wave calms down! |
| `hint.p6` | 最后一幅啦！我躲在贝壳里、玫瑰花瓣里，还有西风的斗篷里——贝壳可是我最喜欢的座位！ | Last one! I'm in the shell, among rose petals and the west wind's cloak — the shell is my favorite seat! |
| `success.p1` | 哇——蒙娜丽莎的微笑回来啦！她刚才……是不是对我眨了下眼？ | Whoa — the Mona Lisa's smile is back! Did she just… wink at me? |
| `success.p2` | 星星全都回到自己的位置啦！今晚的夜空，比我的涂鸦亮一百倍！ | All stars are back! Tonight's sky is a hundred times brighter than my doodles! |
| `success.p3` | 嘘——听，画里的风又恢复正常了。刚才那声……是我打的嗝。 | Shhh — the wind is normal again. That shout earlier… was just my hiccup. |
| `success.p4` | 珍珠回来啦！少女的眼神好像更温柔了……我保证，这次真的没碰她的耳环！ | The pearl is back! Her gaze is gentler now… I promise I didn't touch her earring this time! |
| `success.p5` | 冲浪结束！浪还是北斋的浪，富士山也拿回了雪帽子……我只是路过的小黄团！ | Surf's over! The wave is Hokusai's and Fuji has its snow cap… I'm just a passing blob! |
| `success.p6` | 六幅名画全部修复！你才是真正的修复大师——证书墙集齐啦，黄团给你鞠躬！ | All six restored! You're the true master restorer — the wall is complete, and Blob bows to you! |
| `cert.title` | 修复证书 | Restoration Certificate |
| `cert.no` | 证书编号 No.{no} | Certificate No.{no} |
| `cert.awarded` | 兹证明 {player} 已将《{painting}》恢复原貌 | This certifies that {player} restored "{painting}" to its original glory |
| `cert.time` | 修复用时 {time} | Restoration time {time} |
| `cert.stars` | 修复评价 | Restoration Rating |
| `cert.date` | 颁发日期 {date} | Issued {date} |
| `cert.new` | 新证书已收入档案墙 | New certificate added to the archive |
| `cert.all` | 首席修复师 · 六画全复 | Master Restorer · All Six Restored |
| `cert.all.desc` | 你修复了抽象名画馆的全部六幅公有领域名作。黄团宣布：你是名誉馆长！ | You restored all six public-domain masterpieces. Blob declares you Honorary Curator! |
| `archive.title` | 修复档案 | Restoration Archive |
| `archive.mapTab` | 画廊地图 | Gallery Map |
| `archive.certsTab` | 证书墙 | Certificates |
| `archive.empty` | 还没有证书。去修复第一幅画吧！ | No certificates yet. Restore your first painting! |
| `archive.bestStars` | 最佳星级 {stars}/3 | Best {stars}/3 stars |
| `archive.totalTime` | 累计修复时长 {time} | Total restoration time {time} |
| `toast.saved` | 进度已自动保存 | Progress saved automatically |
| `toast.handLost` | 未检测到手部追踪，可用凝视或手柄继续 | Hand tracking lost — use gaze or controller |
| `toast.webxrUnsupported` | 当前浏览器不支持 WebXR，已切换桌面模式 | WebXR unavailable — desktop mode enabled |
| `toast.audioBlocked` | 点击画面以开启声音 | Click anywhere to enable sound |
| `error.loadAsset` | 部分资源加载失败，正在重试… | Some assets failed to load, retrying… |
| `error.saveCorrupt` | 存档损坏，已创建新存档 | Save data was corrupted; a new save was created |
| `accessibility.subtitlesOn` | 字幕已开启 | Subtitles on |
| `accessibility.reducedMotionOn` | 已开启减少动态效果 | Reduce motion on |
| `legal.credits` | 素材与许可 | Credits & Licenses |
| `legal.pdNote` | 画作均为公有领域素材；代码以 MIT 许可发布 | Paintings are public domain; code is MIT licensed |

---

## 15. 无障碍（Accessibility）

目标：任何玩家都能通关；满足 WCAG 2.1 AA 级别的可感知/可操作要求在 XR 场景的适用部分。

1. **纯凝视可通关**：所有谜题与面板均可通过 head-ray + 600ms dwell 完成；dwell 时间四档可调（400–1000ms）；也支持"凝视定位 + 任意确认键"。
2. **字幕**：黄团每句台词与所有提示文本同步显示字幕（默认开，可关）；字幕为玻璃底条 + 19sp 文字，位于视野下方安全区，不遮挡画作关键区域；字幕与 chirp 同时出现但信息不依赖声音。
3. **色觉安全**：所有状态不仅靠颜色区分——正确=青色环 + 对勾图标 + 上行音；错误=琥珀色 + 轻晃 + 软音；进度=圆点填充 + 数字；高亮使用环形描边 + 四角括号 + 脉冲形状。高对比模式下高亮环加粗到 4dp 并切换 Okabe-Ito 蓝 `#0072B2`/橙 `#E69F00`。
4. **减动效**：`reducedMotion` 开启（或系统 `prefers-reduced-motion` 默认开）后：关闭相机无关的视差漂移、复活演出压缩到 2.5–3s 仅保留光扫、squash 幅度降至 30%、粒子数量减半、传送淡入保留（舒适需要）、无旋转/闪烁超过 3 次/秒。
5. **文字与对比**：字号三档缩放；正文对比度 ≥ 4.5:1；面板玻璃底保证文字区域不随背景画变暗导致对比不足（文字下加 72% 白底板）。
6. **运动舒适**：默认坐姿、snap turn、传送、无平滑移动；提供转向角度选择与平滑移动开关；转场淡入淡出。
7. **操作容错**：无失败、无超时；误点无惩罚；拖拽有大吸附半径；所有按钮 ≥60dp；支持手柄震动与视觉双重反馈；可关闭震动。
8. **光敏安全**：任何闪烁频率 < 3Hz 且面积受控；光扫为慢速亮度渐变（无频闪）；庆祝粒子不做高频闪烁。
9. **左手/单手**：核心操作单手可完成（任一手柄或单手手势或纯 gaze）；面板按钮左右对称布局，不依赖特定手。
10. **认知友好**：一次只呈现一个目标层级；HUD 只显示当前目标与进度；提示文案口语化、每句 ≤ 40 字；无复杂菜单层级（最深 2 层）。

---

## 16. 性能预算（Performance Budget）

目标设备：PICO Space Pro 一体机（移动 XR GPU，WebXR 双目渲染）；目标刷新率 **72fps 稳定**（72Hz 模式；90Hz 作为可选高刷，不承诺），单帧预算 13.9ms（双目）。桌面浏览器（集成显卡）目标 60fps。

### 16.1 硬预算

| 项目 | 预算 | 说明 |
|---|---|---|
| 场景 Draw Calls | **< 100**（峰值含 UI 世界面板 ≤ 120） | 用合批、InstancedMesh、静态合批；UI 面板尽量合并纹理图集 |
| 三角面 | < 150,000（画廊 + 单站画作场景） | 绿植/家具低模；黄团 < 3k 面；画框 < 2k |
| 渲染分辨率 | 每眼 ≤ 设备推荐 1.0×；自适应最低 0.85× | 掉帧时按 0.05 步降渲染比例，恢复滞后 10s |
| 纹理显存 | ≤ 96 MB（压缩后） | 见下 |
| 内存总占用 | < 512 MB（JS 堆 < 200 MB） | 站点切换释放旧纹理 |
| 首包下载 | < 60 MB（压缩资产） | 画作 KTX2 + 音频 OGG + 字体子集 |
| 首次可交互 | 设备上 < 8s（含加载页进度） | 首屏只加载标题 + 画廊基础；站点资产按需加载 |
| 音频声部 | ≤ 16 同时 | 池化 |
| 粒子 | 同屏 ≤ 300 | 星屑/花瓣用 Points + 贴图 |
| 灯光 | 动态灯 ≤ 4（半球/IBL 不计）：当前站 key+fill + 2 盏天花 | 其余 5 站射灯不实例化/禁用 |
| 阴影 | 同时仅 1 盏投影（当前站 key），1024 map | 其余用烘焙/贴片 |

### 16.2 纹理规格

| 纹理 | 规格/格式 | 数量 | 压缩后估算 |
|---|---|---|---|
| 6 幅画作主图 | 2048×2048（P6 可 2048×2560），KTX2 + ASTC 6×6 | 6 | ≈ 1.5–2.5 MB/张，共 ≈ 12 MB |
| 画作 meme 叠加层 | 1024² 透明 ASTC | 6 | ≈ 0.8 MB/张 |
| 画廊地面/墙面 PBR | 1K–2K，KTX2 ASTC（normal/roughness 合并通道） | 各 2–3 套 | ≈ 8 MB |
| 烘焙 lightmap | 2048²（分 2 张） | 2 | ≈ 3 MB |
| 家具/绿植/画框 | 512–1K 图集 | 图集 4–6 张 | ≈ 6 MB |
| UI 图标/面板 | 矢量 + 少量 Canvas 纹理图集 2048² | 2 张 | ≈ 2 MB |
| HDRI（IBL） | 1K–2K PMREM 预过滤 | 1 | ≈ 4 MB |

纹理全部走 KTX2/Basis（ASTC）；不使用未压缩 RGBA 大图；mipmap 开启（UI 纹理除外）。

### 16.3 工程措施

- 渲染：Three.js WebGLRenderer（WebXRManager），`ACESFilmic`，关闭 shadow auto-update 以外的多余通道；静态场景 `frustumCulled` + 静态合批；画作 shader 用单材质 + 少量 uniform（视差层、光扫、波纹），避免每画一套后处理。
- 资产：GLB（Draco/Meshopt 压缩）低模；音频 OGG；字体子集；按站点分包，进入站点时加载、离开后 `dispose()` 几何体/纹理（保留全局图集）。
- 逻辑：谜题状态机与渲染解耦；dwell/射线检测每帧只对当前站可交互列表（≤ 12 个目标）做；避免每帧分配对象。
- 自适应：每 2s 统计帧时间，连续 5s 平均 > 15ms 则降渲染比例/关阴影半径/降粒子；连续 10s < 12ms 且温度正常则逐步恢复。
- 性能验收工具：Chrome `about:tracing`/WebXR 性能面板 + 设备端 `adb` 帧率/内存采样 + 内置 FPS 计数器（设置中可开，QA 用）。

---

## 17. 30 分钟稳定性测试（Soak Test）

### 17.1 自动化浸泡脚本

- 桌面无头/有头浏览器 + WebXR 模拟（或设备端自动化）运行"自动修复机器人"：按 P1→P6 顺序完成全部谜题（机器人调用与真实输入相同的动作接口：dwell 600ms、拖拽到正确槽位、按序列点选），完成证书与面板关闭，然后从 P1 重玩；**循环 2 轮 + 画廊漫游/面板开关混合，总时长 ≥ 30 分钟**。
- 每 5s 采样：FPS、帧时间 P95、Draw Calls、三角面、JS 堆、GPU 纹理内存、AudioContext 状态、IndexedDB 写入次数与耗时。
- 每 60s 执行一次：打开/关闭地图与档案各 2 次、切换语言一次（zh↔en 后切回）、切换设置项（减动效/字号/dwell）一次、触发一次提示。

### 17.2 通过标准

| 指标 | 标准 |
|---|---|
| 崩溃/ANR | 0 次；无未捕获异常导致会话退出 |
| 帧率 | 设备端 30 分钟平均 ≥ 72fps；P95 帧时间 ≤ 16ms；后 15 分钟相对前 5 分钟平均帧率下降 < 10%（热节流） |
| Draw Calls | 全程峰值 < 120，稳态 < 100；站点切换后不累积 |
| 内存 | JS 堆在首个 5 分钟预热后增长 < 20MB，且每轮循环后回落（无单调泄漏）；总内存 < 512MB |
| 纹理/几何体 | 站点反复进出后 GPU 纹理内存稳定（dispose 生效），无重复上传累积 |
| 音频 | AudioContext 不出现 suspended 卡死；声部数 ≤ 16；无音频报错 |
| 存档 | 自动保存 ≥ 每 5s 节流与关键事件写入均成功；30 分钟后存档可被新会话正确读取，进度与证书数一致（6 证 ×2 轮最佳星保留） |
| 输入 | 无 dwell 进度卡死、无拖拽状态残留（如切换站点后 `dragActive` 复位） |
| 语言/设置 | 切换后所有面板文案立即更新，无 key 泄漏（不显示 `hint.p2` 这类裸 key） |

### 17.3 人工设备验收

在 PICO Space Pro 上由 QA 佩戴连续游玩 30 分钟（含完整通关 1 次 + 重玩 2 幅 + 面板操作），记录：舒适度（无眩晕/眼疲劳主诉）、手柄/手势/gaze 三种输入各至少完整完成 1 幅、发热与电量、实际帧率（内置计数器）。

---

## 18. 验收清单（Acceptance Checklist）

### 18.1 内容与流程
- [ ] 目录 `/Users/ln/Developer/Personal/meme-museum-xr/docs/GDD.md` 存在且与本文件一致；工程仓库初始化（MIT LICENSE、README、`ASSET_CREDITS.md` 素材台账）。
- [ ] 标题 → 画廊 → 站点 → 谜题 → 修复演出 → 证书 → 档案面板 → 下一站流程完整可走通；6 幅画全部可修复。
- [ ] 首 60 秒脚本节拍全部实现：新存档无任何文字教程情况下，QA 新人（未看过设计）能在 60s 内完成 2 次收集。
- [ ] 6 幅画的恶作剧、谜题类型、目标数、提示文案、成功台词、复活演出与第 4 节逐条一致。
- [ ] 黄团为原创设计，无任何既有角色名称/造型元素；全项目不出现禁用角色名。

### 18.2 谜题参数
- [ ] gaze dwell 默认 600ms，进度环可见，离开衰减正确；四档可调生效。
- [ ] 找黄团目标数 P1=5、P6=4；命中区 ≥ 48px/碰撞半径达标；收集反馈与进度正确。
- [ ] 归位 P3=2×3=6、P5=3×3=9；吸附半径 0.12m（3×3 可 0.10）、120ms 吸附、锁定后涂鸦淡出；放错无惩罚。
- [ ] 顺序 P2=5（螺旋顺序 S1→S5）、P4=3（亮度顺序 L1→L3）；错误不重置、有柔和反馈与下一目标脉冲。
- [ ] 提示 20s 闲置触发黄团 peek + 台词 + 目标脉冲；主动按钮可用；`hintsUsed` 计数正确。
- [ ] 星级规则：0 提示=3★、1 次=2★、≥2=1★；证书必发；6 证通关仪式与称号正确。
- [ ] 全程无失败/倒计时/生命系统。

### 18.3 UI 与文案
- [ ] 第 14 节全部 key 在 zh-CN/en 下有译文，无裸 key、无硬编码中文（除字体名）；语言切换即时生效并持久化。
- [ ] 所有可交互元素命中区 ≥ 60dp；字号阶梯与对比度达标；无黑色描边、无纯黑文字、无 AI 式渐变。
- [ ] 白色液态玻璃面板在真实画廊背景上文字可读；面板布局在坐姿视野安全区内。
- [ ] 证书卡含编号、画名、星级、用时、日期；档案面板地图 + 证书墙两个标签均工作。

### 18.4 输入与舒适
- [ ] 桌面鼠标/键盘映射表全部动作可用（含 1–6 选站、M/C/H/Esc、拖拽、dwell 悬停）。
- [ ] WebXR 手柄：Trigger 确认/拖拽、摇杆 snap turn、面部键地图/档案、Menu 暂停、震动反馈。
- [ ] WebXR 手势：pinch 选择/拖拽、手部射线；丢失后有提示且 gaze 可继续。
- [ ] 纯 gaze 可完整通关至少 1 幅画（QA 实测）。
- [ ] 默认坐姿、眼高 1.5m 可校准；snap turn 30°（15/30/45 可选）；传送 6 站；默认无平滑移动。

### 18.5 音频与无障碍
- [ ] 第 12 节事件表全部有声音且与视觉反馈配对；黄团 chirp 为 Web Audio 合成；字幕默认显示。
- [ ] 减动效开关生效（视差/演出/粒子/squash 降级）；`prefers-reduced-motion` 自动默认。
- [ ] 色觉安全：状态不靠颜色 alone；高对比模式生效；字号缩放三档。
- [ ] 无 >3Hz 闪烁；静音环境下可凭视觉完成全部谜题。

### 18.6 性能与稳定性
- [ ] PICO Space Pro 实测稳态 72fps（平均 ≥72，P95 ≤16ms）；Draw Calls 稳态 <100；三角面 <150k；纹理显存 <96MB；内存 <512MB。
- [ ] 30 分钟浸泡测试满足第 17.2 全部标准；存档在中断/重进后完整恢复。
- [ ] 站点反复切换无纹理/几何体/事件监听/AudioContext 泄漏。

### 18.7 合规
- [ ] 6 幅画素材均有 PD 许可依据并记录来源 URL 与许可标签；《呐喊》按第 4.3/19 节完成发行地区法律复核。
- [ ] 所有 CC0/ OFL 资产（PBR、模型、音频、字体）许可登记在 `ASSET_CREDITS.md` 与 `web/art/CREDITS.json`；代码含 MIT LICENSE 与第三方声明。
- [ ] 无任何凭据/私有信息进入仓库；无未授权外部网络请求（或仅必要的无追踪资源加载）。

---

## 19. 法律与资产合规

- **代码**：MIT License；仓库根目录放 `LICENSE`（MIT）与 `THIRD_PARTY_NOTICES.md`。
- **画作**：仅使用公有领域扫描件，优先 PD-Art、Wikimedia Commons 中标注 `Public Domain` / `PD-Art` 的文件；逐幅记录：作品名、作者、逝世年份、来源 URL、扫描件许可标签、获取日期、色彩校准说明。
  - 达·芬奇（1519 卒）、梵高（1890）、维米尔（1675）、北斋（1849）、波提切利（1510）均满足"作者逝世逾 100 年"。
  - 蒙克（1944 卒）：1893 年《呐喊》在美因出版年代进入公有领域，在欧盟/中国的作者死后保护期亦已届满；上线前由法务按 PICO 商店发行地区复核具体图像文件的 PD 标签，必要时改用 PD-Art 的明确 PD 版本。
- **黄团**：原创角色，著作权归项目；保留设计源文件与创作记录；不得使用、改名或影射任何现有黄色卡通角色（含"奶龙""奶蛙"等）；商店素材与宣传中使用本设计稿。
- **PBR/模型/ HDRI**：仅用 CC0（ambientCG、Poly Haven、Kenney 等）；若使用 CC-BY 素材则在 `ASSETS.md` 署名并在游戏 `legal.credits` 面板展示。
- **音频**：合成音频归项目（MIT/CC0 释放均可）；采样仅用 CC0 或自有录制；逐条登记。
- **字体**：Noto Sans SC / Noto Serif SC / Inter 为 SIL OFL 1.1，随包保留许可文本；子集化不改变许可义务。
- **隐私**：v1 无账号、无分析 SDK、无外部上报；存档仅存本机；如未来加入统计须另行授权与隐私政策。
- **内容尺度**：恶作剧为温和 meme 拼贴，不涉及政治、宗教嘲讽、暴力、低俗；对原作保持尊重，修复后完整呈现。

---

## 20. 里程碑建议（供排期参考）

| 里程碑 | 内容 | 验收 |
|---|---|---|
| M1 垂直切片（约第 1–2 周） | 画廊白盒 + 黄团 idle/peek + P1 找黄团 + gaze dwell + 桌面/手柄输入 + 基础存档 | 可在设备上走完 P1 全流程，帧率达标 |
| M2 六画内容（第 3–5 周） | 6 幅 PD 素材与 meme 层；三类谜题全部参数化；P2–P6 演出与证书 | 第 18.1/18.2 清单全过 |
| M3 体验与 UI（第 6–7 周） | 液态玻璃面板、双语全量、地图/档案、音频全事件、提示系统、无障碍选项 | 第 18.3/18.5 清单全过 |
| M4 性能与稳定（第 8 周） | 压缩纹理、光照预算、自适应分辨率、30 分钟浸泡、设备实测 | 第 18.6 清单全过 |
| M5 合规与发布候选（第 9 周） | 资产许可台账、法律复核、商店材料、QA 新人 60 秒测试、RC 构建 | 第 18.7 与全清单签字 |

**v1 明确不做**：多人/社交、UGC 关卡、真人配音、DLC 画作、云存档与账号、平滑移动默认开启、旋转碎片难度（留 v1.1）。

---

*本 GDD 为开发与验收的唯一设计基线；任何数值/内容变更须更新版本号并同步第 5、14、16 节参数表。*
