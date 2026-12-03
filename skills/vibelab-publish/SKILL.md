---
name: vibelab-publish
description: Take any PICO Spatial / Android XR Gradle project to a PICO Vibe Lab submission-ready state with the vibelab-starter toolkit. Use when an agent is asked to prepare, audit, fix, or pre-submit a PICO Vibe Lab app or PICO Space Program contest entry — running tools/vibelab_check.py (repo shape, Gradle/AGP/SDK/ABI, forbidden secrets, vibelab.yaml schema/enums/lengths, media dimensions, zipalign -P 16 and ELF 16KB alignment), filling vibelab.yaml, regenerating icon/poster assets with tools/make_icon.py and tools/make_poster.py, renaming the package with tools/rename_package.py, or verifying the JDK 17 cloud build. Also covers the web-form and pico-release-cli submission routes and the steps only a human can do (developer account login/real-name, final form/CLI submit, AI-field truthfulness, contest eligibility and conflict-of-interest declarations, headset verification).
---

# Vibe Lab 发布就绪工作流（PICO Spatial）

本技能指导 Agent 把任意 PICO Spatial（Android Spatial）工程带到 **Vibe Lab 可提交状态**。
规则事实源是本仓 `tools/vibelab_rules.json`（机器可读，证据基准 2026-12-04）与
`docs/VIBELAB_RULES.md`（中文权威规则全集，含来源链接与“待复核清单”）。
平台处于上线早期，字段/政策会变化；正式提交前必须按 `docs/VIBELAB_RULES.md §10`
复核当期网页表单与 CLI 版本。

## 0. 铁律与边界

- `tools/vibelab_check.py` 与 `tools/test_vibelab_check.py` **只用 Python 标准库**，
  一律用 `python3 -I` 运行（隔离模式，不依赖 PyYAML/Pillow）。
- 检查器**只读**目标仓库与 APK；`zipalign -c` 是只读校验，不会改写 APK。
- 审计其他仓库时只读：`gazedrop-xr`、`netsight-mr`、`holovoice-xr`、
  `pico-space-pro-kit` 等仓库未经用户明确授权不得编辑。修复工作在目标项目自己的
  可写检出/分支中进行。
- **不要连接或操作 PICO 头显**；真机安装、启动、30 分钟 soak 由人类完成。
- 提交、推送、外部发布、账号登录、密钥/Deploy Key 配置都是人类授权动作（见 §8）。
- 不把任何密码、Token、keystore、`.env`、部署私钥写入仓库或输出到对话。

## 1. 确定 Gradle 根与工作起点

检查器的 `repo_path` 是**含 `settings.gradle(.kts)` 的 Gradle 工程根**：

- 单应用仓（vibelab-starter、wordspace-xr 形态）：传仓库根。
- Monorepo（gazedrop-xr / netsight-mr / holovoice-xr 形态）：Gradle 根在 `android/`，
  传 `.../<repo>/android`。Vibe Lab 云打包要求“仓库根 = Gradle 根、一仓一应用”；
  若要直接用 GitHub 仓提交，团队做法是把 `android/` 内容提升为独立提交仓
  （见 `docs/VIBELAB_RULES.md §2.1 R4` 的本机实证），或在该 `android/` 目录本身
  作为独立 GitHub 仓。

两种起点：

1. **新作品**：Fork `vibelab-starter`，它已对齐全部硬红线（JDK17/Gradle 8.13/
   AGP 8.13.2/SDK 35/min32/arm64-v8a/useLegacyPackaging=false/16KB 对齐/无签名配置），
   自带 `vibelab.yaml`、图标海报管线、改包名脚本与本检查器。
2. **已有工程**：直接用本仓检查器审计目标 Gradle 根；如需把检查器纳入目标仓 CI，
   复制 `tools/vibelab_check.py` 与 `tools/vibelab_rules.json` 两个文件到目标仓
   `tools/`（规则文件必须与脚本同目录；也可用环境变量 `VIBELAB_RULES_JSON` 指定）。
   可选复制 `tools/test_vibelab_check.py`。

## 2. 运行检查器（核心迭代循环）

```sh
# 仓库 + 清单 + 物料静态检查；若已构建出 APK，会自动探测
# （vibelab.yaml build.apk_path -> app/build/outputs 标准产物）并追加 APK 三项检查
python3 -I tools/vibelab_check.py <gradle-root>

# 显式指定 APK（zipalign -c -P 16、ELF p_align、体积）；自动探测找不到时用这个
python3 -I tools/vibelab_check.py <gradle-root> \
  --apk <gradle-root>/app/build/outputs/apk/release/app-release-unsigned.apk

# CI / 工作流用 JSON
python3 -I tools/vibelab_check.py <gradle-root> --apk <apk> --json
```

- 裸命令的 APK 自动探测只认磁盘上真实存在的产物；未构建时安静跳过 APK 检查，
  并保留 `build.apk_path` 不存在的 WARN 提示先构建。`--apk` 始终优先。

- 输出每条 `[PASS] / [WARN] / [FAIL]` + 中文说明 + `修复建议`。
- 退出码：`0` = 无 FAIL（允许 WARN）；`1` = 有 FAIL；`2` = 路径/参数错误。
  CI 中应把 FAIL 作为阻断；WARN（占位符、网页/CLI 长度口径差异、参赛前缀等）
  要逐条人工确认。
- 修改检查器后运行自测：`python3 -I tools/test_vibelab_check.py`
  （本仓 `tools/test_vibelab_check.py` 实测 44 个 unittest，夹具在临时目录生成，含 APK 自动探测与合成 ELF 对齐用例；也可
  `python3 -I -m unittest discover -s tools -p 'test_*.py'`）。

推荐循环：**构建 → 带 `--apk` 跑检查 → 按 FAIL 修复 → 重新构建 → 复跑直到
0 FAIL → 处理 WARN → 人类填写真实信息并提交**。

## 3. 硬红线（检查器已编码，修复时对照）

| 维度 | 要求（rules JSON / docs §0、§3、§9） |
| --- | --- |
| 仓库形态 | 根有 `settings.gradle(.kts)`；恰好 1 个应用 `com.android.application` 模块（根 build 里 `apply false` 的插件声明不计）；`gradlew`、`gradlew.bat`、`gradle/wrapper/gradle-wrapper.jar`、`.properties` 齐全且提交 |
| 禁用项 | 无 `mavenLocal()`；无私有/凭据/内网 Maven（允许 `google()`、`mavenCentral()`、`gradlePluginPortal()`、`https://artifact.bytedance.com/repository/Volcengine`）；构建脚本无 `storeFile/storePassword/keyPassword`；无 `*.jks/*.keystore`、`.env`；`local.properties` 不得被 git 跟踪；`gradle.properties` 不得有 `org.gradle.java.home`；Gradle 不得调用 node/npm/npx/yarn/pnpm（Web 产物必须预构建入库） |
| 签名 | Vibe Lab 云端统一签名；Android Spatial release 默认**不挂签名配置**，产物为 `app-release-unsigned.apk`。本地头显调试可用 `-Pvibelab.localDebugSigning=true` 条件启用 debug 签名（starter 模式）；无条件 `signingConfig = signingConfigs.getByName("debug")` 会被 WARN |
| Wrapper | Gradle `8.13`（distributionUrl 指向 services.gradle.org） |
| AGP | `8.13.x`（离线缓存验证版本 8.13.2；版本目录 `gradle/libs.versions.toml` 的 `agp`） |
| SDK | `compileSdk/targetSdk ∈ {35,36}`；`minSdk ≤ 35`；PICO Spatial BOM 6.3.4 团队验证下限 `minSdk=32`（低于 32 会 WARN） |
| 字节码 | Java/Kotlin target ≤ 17（云 JDK 17；团队基线 11） |
| ABI | `ndk { abiFilters }` 仅 `arm64-v8a`；APK 内 `lib/` 也只能有 arm64-v8a |
| 16KB | `packaging.jniLibs.useLegacyPackaging = false`；每个 `.so` 的 PT_LOAD `p_align ≥ 0x4000`；`zipalign -c -P 16 -v 4 <apk>` 通过（build-tools ≥ 35，检查器自动选 `$ANDROID_HOME/build-tools/<最新>`） |
| 体积 | APK < 100 MiB（GitHub 单文件硬上限 104857600 字节；50 MiB 警告） |
| 包名 | `applicationId` 不得含 `template`/`com.UnityTechnologies`/`com.DefaultCompany`/`com.pico.*.template`；首次提交后不可变、不可与他应用重复 |

## 4. 填写 `vibelab.yaml`（Schema/限制/枚举）

检查器用内置小 YAML 解析器（支持本仓清单子集：缩进映射、块序列、`|`/`>` 块标量、
引号、行内注释、流序列），规则全部来自 `vibelab_rules.json`。关键契约：

- `app.name` 1–50 字符；`app.slogan` 1–80；`app.description` 1–1000；
  `version.name` 1–50；`version.notes` 1–1000（按 Unicode 码点）。
  Markdown 仅允许 H1–H3、加粗、有序/无序列表、超链接、代码块；表格/图片/HTML/
  H4+/删除线/引用会 WARN。
- `app.category` ∈ `application | game`（中文“应用/游戏”仅网页表单口径）。
- `app.tags`：**CLI yaml 路线去重后必须恰好 1 个**官方 11 键之一
  （`vibelab_server_vibe_app_tag_utility/productivity/education/social_lifestyle/
  media_entertainment/strategy/role_playing/casual_puzzle/action_shooter/
  competitive/vibelab_server_all_apps_type_other`）。网页表单可多选最多 10 个
  字典+自定义标签，自定义每个 ≤10 字符。
  已知勘误（检查器会直接 FAIL 并给修复）：`..._utilities`（复数）→ `..._utility`；
  `..._accessibility` 不在字典 → 用 `..._utility` 加自定义标签 `无障碍`/`字幕`。
- `app.icon` 1024×1024（CLI 接受 JPG/PNG，网页要 JPG）≤4 MiB；
  `app.landscape` 2560×1440 JPG/PNG ≤5 MiB（必填）；
  `app.detail_images` 1–7 张 2560×1440 ≤5 MiB；`app.videos` ≤3 个 MP4 ≤500 MiB、
  1080p/1440p、封面 2560×1440 ≤5 MiB。尺寸按文件头精确校验，不接受近似。
- `build.repo_url` 必须匹配 GitHub URL 正则；`build.repo_visibility ∈ public|private`
  （私有仓需在 GitHub 配置标题为 **PICO Vibe Lab** 的只读 Deploy Key）；
  `build.commit_sha` 可省略（CLI 用本地 HEAD），填写则必须是 40 位十六进制且非全零。
- `build.tech_stack` ∈ `android_spatial|unity|ue|godot`（自定义 CLI ≤20 字符，
  网页“其他”≤10；11–20 字符会 WARN）。
- `build.ai_tool` 必填且真实：预设 `Claude Code | Codex CLI | Cursor | Trae CLI |
  GitHub Copilot`，或自定义（同样有 10/20 字符口径）。
  `build.ai_model` 必填非占位。**这两个字段面向用户展示，真实性由创作者负责**；
  模板里的 `TODO_REPLACE_WITH_YOUR_REAL_MODEL` 必须替换。
- `build.features` 至少 1 项，枚举仅
  `body_tracking | hand_tracking | eye_tracking | expression_simulation | avatar |
  mixed_reality | mixed_reality_capture | controller_support | none`；
  `none` 不可与其他组合。`microphone` 不是特性枚举（麦克风能力写进 description/notes）。
  只声明真机已实现并验证、且有降级路径的能力。
- `build.teammates` ≤3（CLI 每个 ≤20、网页 ≤10 字符）。
- 团队扩展段（官方 CLI 会剥离，仅供本仓 CI/检查器）：`build.working_dir/command/
  apk_path/abi/min_sdk/compile_sdk/target_sdk/page_size_kb` 与 `spatial.sdk/
  icon_spec/experimental_api/containers`；检查器会把它们与 Gradle 实际配置交叉核对，
  不一致给 WARN。

## 5. 物料与包名管线（starter 自带）

```sh
# 改包名（先 --dry-run 看改动；会同步 Gradle applicationId/namespace、源码目录与引用）
python3 tools/rename_package.py io.github.<you>.<app> --dry-run
python3 tools/rename_package.py io.github.<you>.<app>

# 图标：把自己的 1024x1024 透明 Logo 放到 store/source/icon-source-1024.png，然后
.venv/bin/python tools/make_icon.py --accent '#2E7D7B'  # 产出 store/icon-1024.jpg + R1001 三层 PNG/SDF
.venv/bin/python tools/make_icon.py --check              # 校验资产 + 前标边距，打印实测 px/%
# 构图规则（2026-12-04 起，移植 vibelab-starter 3c212da）：
#   layer_0 = 不变的 R1001 内切圆背景；layer_1 = 单个品牌强调色玻璃卡
#   （盒 (224,316)-(800,708)，576x392；旧圆环+白 plate 已删除）；layer_2 = 前标。
#   前标按 alpha>=128 包围盒自动缩到 <= 卡宽/卡高的 70% 并居中，四边留白 >=12%
#   （本作黄团实测紧轴 15.1%：左 25.0% / 右 24.8% / 上 15.1% / 下 15.1%，96px 清晰）。
# --check 阈值：任一边 padding <8%（含贴边/溢出）= FAIL 退出 1；8%-12% = WARN 退出 0；>=12% = PASS。
# 改完图标必须跑 make_icon.py --check 看到 check: OK / -> PASS。

# 海报/详情/方海报（可用真机截图；内置 OFL Noto Sans SC）
# 截图在玻璃框内按 contain 完整缩放（模糊同图铺底），绝不裁切 UI 边缘
python3 tools/make_poster.py --screenshot store/source/你的截图.png \
  --title "你的作品名" --title-en "Your App Name" \
  --caption "中文一句话" --caption-en "English tagline"
# 产物：store/poster-2560x1440.jpg、store/detail-1.jpg（带 caption 框）、store/square-poster-1024.jpg
# 注意：本仓 store/detail-1..7.jpg 是 CDP 原始 2560x1440 玩法截图经 convert 步骤转 JPEG，
# 跑 make_poster 后需用捕获转换流程重写 detail-1..7，不要把带 caption 的 detail-1 留在提交集。
```

`make_icon.py`/`make_poster.py` 依赖 Pillow。在 Homebrew/uv 等 PEP 668
externally-managed Python 上 `pip install --user` 会被拒，优先建虚拟环境：
`python3 -m venv .venv && .venv/bin/pip install pillow`，然后用
`.venv/bin/python tools/make_icon.py`（或 `uv venv && uv pip install pillow && uv run ...`）；
各脚本缺 Pillow 时会打印同样的安装提示。**`vibelab_check.py` 与
`rename_package.py` 不需要 Pillow/PyYAML，纯标准库，一律 `python3 -I` 运行**。
赛事另需 `store/square-poster-1024.jpg`（1024×1024 JPG ≤5 MiB）。

## 6. 构建验证（JDK 17 云口径 + JDK 21 本地）

Vibe Lab 云打包固定 **JDK 17**、Gradle 8.13、AGP 8.13.x。本机已用 mise 安装
Temurin 17/21，离线 Gradle 缓存含 AGP 8.13.2、Kotlin 2.1.20、PICO Spatial BOM 6.3.4。

```sh
# 云等价构建（JDK 17，离线）——提交前必须跑通
mise install java@temurin-17          # 已安装时为 no-op（用户级、可逆）
JAVA_HOME="$(mise where java@temurin-17)" \
ANDROID_HOME="$HOME/Library/Android/sdk" \
  ./gradlew --offline clean assembleRelease

# 本地常用 JDK 21 也可（字节码目标 ≤17）
JAVA_HOME="$HOME/.local/share/mise/installs/java/temurin-21" \
ANDROID_HOME="$HOME/Library/Android/sdk" \
  ./gradlew --offline assembleRelease

# 仅本机头显调试时给 release 挂 debug 签名（默认关闭，CI/云不启用）
./gradlew assembleRelease -Pvibelab.localDebugSigning=true
```

验收：`app/build/outputs/apk/release/app-release-unsigned.apk` 存在；随后用 §2 的
`--apk` 检查确认 zipalign/ELF/体积。规则文档 §6 还要求干净克隆构建与同版 30 分钟
连续运行（后者在真机由人类完成）。

## 7. 两条提交路线（Agent 备料，人类提交）

**路线 A（主路径）：网页表单 + 平台云打包**

1. 人类登录 <https://developer-cn.picoxr.com/vibelab/myapp>（中国区手机号开发者账号；
   注册/实名/登录凭据 Agent 不得代填）。
2. Agent 已完成：仓库推送（**仅在用户明确要求时** commit/push）、`git rev-parse HEAD`
   取 40 位 SHA、检查器 0 FAIL、物料齐备。
3. 人类在表单填写/上传：仓库 URL + 完整 Commit ID、技术栈 Android Spatial、
   名称/简介/标签/特性、AI 工具与模型（**本人确认真实**）、图标海报详情图；
   私有仓先在 GitHub 添加平台提供的、标题 `PICO Vibe Lab` 的只读 Deploy Key。
4. 人类点击提交；云端拉取锁定 Commit 做 JDK17 打包校验，通过后人工内容审核；
   拒绝原因与构建日志在作品详情页可见，可把日志贴回给 Agent 定位修复。

**路线 B：CLI（`@picoxr/pico-release-cli-cn@0.1.16`，Node ≥ 20）**

```sh
npm install -g @picoxr/pico-release-cli-cn@latest --registry https://registry.npmjs.org
pico-release-cli-cn --help        # add / push / commit / push --wait 等
```

`vibelab.yaml` 即该 CLI 的清单；CLI 登录走浏览器/本地凭据（keytar），登录动作由人类
完成。CLI 的 zod 契约与长度/枚举口径以 `tools/vibelab_rules.json` 中
`manifest.profiles.cli_yaml_v0_1_16` 为准（tags 恰好 1 个预设键、icon 必填等）。
任何 `pico-release-cli-cn ... push/commit` 都是外部发布写操作，必须先向用户展示
将提交的内容并获得明确授权。

## 8. 必须留给人类的事项（Agent 不得代行）

- **开发者账号**：PICO 中国区账号注册（手机号 + 网络实名制）、登录、验证码、
  组织认证（Vibe Lab 个人免费无需组织认证；Store 付费才需要）。
- **最终提交**：网页表单点击提交 / CLI 发布命令的实际执行与确认；提交会锁定
  Commit 并触发云构建与审核，属于不可逆的外部写。
- **AI 字段真实性**：`build.ai_tool`/`build.ai_model` 必须是该作品真实生产工具链；
  Agent 可以提示候选与格式，但必须由创作者确认，不得照抄模板或虚构模型。
- **赛事资格与利益冲突（COI）**：PICO Space Program 每队含组长最多 4 人、
  指定 1 名联系人；直接参与办赛的主办/承办人员、评审及其直系亲属排除；
  获奖后每位成员需提供姓名与身份证号（PICO 代扣个税）、作品须在 Vibe Lab 以真实
  信息发布并保持可下载。年龄 ≥18、报名手机号与开发者账号一致等口径在规则 JSON
  中标记为“本地调研、官方文本未逐字证实”，由人类在当期报名表单核对。
- **赛事前缀**：简介首行 `【PICO Space Program 参赛作品】` 是团队多份口径但未在
  抓取的赛规 PDF/首页静态文本中证实；是否加由人类对照当期表单/FAQ 决定
  （检查器对此只给 WARN）。
- **真机与合规**：头显安装/启动/退出、30 分钟 soak、多窗口与交互验收；
  中国大陆内容合规（违法/安全/隐私等）、必要的中文隐私政策与 UGC 审核能力。
- **仓库与密钥操作**：`git push`、开 PR、GitHub Deploy Key 添加、任何凭据/
  1Password 取用按用户全局协作规则与明确授权执行。

## 9. Space Program 2026 中国区关键时间（rules JSON，证据 2026-12-04）

报名开放 2026-10-29；交件 **2026-12-19 09:00 (UTC+8) 截止**；评审 12-19→12-23；
决赛 2026-12-26 北京大钟寺。截止前可多次更新，**最后一次有效提交**进评审，
截止后不得借补正新增参评功能。赛事额外物料：1024×1024 方海报；
多窗口是基础评分项（starter 的主窗口+第二窗口+Subwindow 即对齐此点）。

## 10. 检查器在真实工程上的已知发现（2026-12-04 基线，供修复参考）

用本检查器只读审计团队已有工程时，稳定复现以下问题类型（详细勘误见
`tools/vibelab_rules.json` 的 `enums.tags_known_noncanonical_in_local_manifests`
与 `features_noncanonical_local`）：

- `gazedrop-xr/android`、`netsight-mr/android`：tag 用复数 `..._utilities` 且列 2 个
  tag（CLI 要求 1 个单数键）；缺 `landscape` 与 `detail_images`（磁盘上已有
  `assets/banner-wide-2560x1440.png` 但未在 yaml 引用）；release 无条件挂 debug
  签名（WARN）；`ai_tool: Antigravity` 11 字符（网页“其他”≤10，WARN）；
  简介缺参赛前缀（WARN）。其现有 release APK 的 zipalign/ELF 16KB/体积均 PASS。
- `holovoice-xr/android`：slogan 102 > 80、description 1424 > 1000；
  tag `..._accessibility` 非法且 2 个 tag；features 含非法 `microphone`；
  缺 `detail_images`；其余工具链/APK 对齐 PASS（2 个 .so 均 ≥0x4000）。
- 新建中的 `wordspace-xr`（Gradle 根即仓根、尚无提交）：缺 `vibelab.yaml`（FAIL）；
  磁盘 `local.properties` 未跟踪且已被 .gitignore（WARN，符合预期）；缺赛事方海报
  （WARN）；minSdk=35 在允许区间但高于 Spatial 团队验证下限 32，需确认目标设备；
  debug APK 的 zipalign/ELF/体积 PASS。

对这些仓库的任何修改都必须在用户授权后、在各自仓库内进行；本技能与检查器本身
不自动改写它们。

## 11. 交付给编排/CI 的结果格式

需要汇报时，给出每个被检仓库的：检查路径、`verdict`（pass/fail）、
`PASS/WARN/FAIL` 计数、全部 FAIL 与关键 WARN 的中文消息、APK 三项结果、
使用的规则版本与证据日期；若改动了检查器/技能并提交，附上 commit hash。
JSON 报告（`--json`）是权威结构化输出，可直接解析。
