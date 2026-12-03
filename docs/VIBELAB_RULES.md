# PICO Vibe Lab 提交与云打包规则全集（VibeLab Starter 权威规则表）

> 用途：`vibelab-starter` 模板仓与 `tools/vibelab_rules.json` 校验器的唯一规则依据。
> 证据基准日：**2026-12-04**（所有官方页面与 npm 包均于当日实际抓取/下载并解析）。
> 语言：简体中文。每条规则后标注来源：`【官方 URL】` 为当日抓取的官方页面/文件；`【CLI 0.1.16】` 为官方 npm 包 `@picoxr/pico-release-cli-cn@0.1.16` 内的 zod 契约；`【本地路径】` 为本机已有调研与项目证据。
> 证据分级：**[官方明文]** = 官方页面/PDF/CLI 包内逐字可查；**[本地调研]** = 本机研究文档/项目清单的归纳（含对官方内容的转述）；**[实践推断]** = 团队踩坑与工程经验，非平台承诺。
> 平台处于上线早期（头显客户端 `com.picovr.vibelab` 2.0.3 / versionCode 20003，2026-12-03 更新），字段与政策可能快速变化；正式提交前必须按文末「待复核清单」复核当期页面。

---

## 0. 一页速览（硬红线）

1. **账号**：免费 PICO 开发者账号（中国区手机号注册、网络实名制）即可提交 Vibe Lab，**个人无需组织/企业认证**；提交通道当前**固定中国大陆**。【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/) · [注册开发者帐号](https://developer-cn.picoxr.com/document/distribute/create-a-developer-account/) · [分发页](https://developer-cn.picoxr.com/distribute/)
2. **提交物**：只接受 **GitHub 仓库地址 + 完整 40 位 Commit ID**（`git rev-parse HEAD`），**不接受直接上传 APK**；一仓一应用、**仓库根 = Gradle 工程根**、只有一个 Application module、产物仅 APK（不支持 AAB/Split）。【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/) · [提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)
3. **云工具链（Android Spatial）**：云端 **JDK 17**、**Gradle wrapper 8.13**、**AGP 8.13.x**、`compileSdk/targetSdk = 35 或 36`、`minSdk ≤ 35`、Java/Kotlin target ≤ 17、ABI 仅 `arm64-v8a`、建议/按 Android 16 政策做 **16 KB ELF 页对齐（LOAD 段 ≥ 0x4000）**。【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)；16KB 口径见 §3.5 证据说明。
4. **依赖与构建**：依赖只能来自公开 Maven（PICO SDK 走 `https://artifact.bytedance.com/repository/Volcengine`，另有 `google()`/`mavenCentral()`/`gradlePluginPortal()`）；**禁止 `mavenLocal()`、私有凭据、内网源**；**云构建不调用 Node**，前端产物必须先构建入库。【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)
5. **签名与密钥**：APK 由 Vibe Lab **统一签名**；仓库不得含 `local.properties`、keystore、签名密码、token、部署私钥、`.env`；Android Spatial 构建脚本不得配置 release 签名（保留配置时签名文件缺失也必须能构建成功）。【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)
6. **单文件**：GitHub 单文件 ≤ **100 MB**（超过 50 MB 警告）。【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)
7. **物料**：图标 1024×1024 JPG ≤4 MB（选填）；宽海报 **2560×1440 JPG ≤5 MB（必填）**；详情截图 **1–7 张 2560×1440 ≤5 MB（必填，JPG/JPEG/PNG）**；视频 **≤3 个 MP4 ≤500 MB、1080p/1440p**（选填）；赛事另需 **1024×1024 方海报 JPG ≤5 MB**。【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/) · [赛规 PDF](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf)
8. **文案**：名称 ≤50 字符；一句话简介 ≤80；应用简介/版本说明各 ≤1000 字符，Markdown 仅允许 **H1–H3、加粗、有序/无序列表、超链接、代码块**；内容标签最多 10 个（10 个字典大类 + 自定义每个 ≤10 字符）；特性标签至少 1 项（9 选 1 枚举）；队友 ≤3。【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)
9. **AI 字段必填且面向用户展示**：AI IDE/创作工具（Claude Code / Codex CLI / Cursor / Trae CLI / GitHub Copilot / 其他）+ 主要 AI 模型（可模糊搜索预设或自定义），必须按该作品**真实生产工具**填写。【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)
10. **审核状态机**：草稿 → 审核中 → 审核拒绝（可看错误日志/原因，修复后重新提交）/ 在架（展示版本名）/ 已下架；结果走站内信；**「我的作品」显示在架 + 头显详情页可打开才算上架回执**。Android Spatial/Unity 先过云端自动打包校验再人工审核。【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)
11. **Space Program 绑定**：2026 中国区报名+交件 **2026-12-19 09:00（UTC+8）截止**；获奖作品**必须在 Vibe Lab 以真实信息发布并保持可下载、配合标注**，违约可被要求 **15 个工作日内全额退还奖金**；参赛作品按本地多份官方转述口径需在 Vibe Lab 简介首行加 `【PICO Space Program 参赛作品】`（该前缀在本次抓取的 PDF/首页静态文本中未直接出现，见 §10 待复核 #1）。【官方明文】[赛规 PDF](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf) · [赛事官网](https://spaceprogram-cn.picoxr.com/)；前缀证据见 [本地] `/Users/ln/Developer/Personal/pico-space-pro-kit/docs/CONTESTS_AND_AWARDS.md`

---

## 1. 账号、区域与参赛主体

### 1.1 PICO 开发者账号（Vibe Lab 准入）

| 规则 | 内容 | 来源 |
| --- | --- | --- |
| 账号免费 | 官方原文「创建免费的开发者帐号」；未发现注册费/年费/保证金 | 【官方明文】[注册开发者帐号](https://developer-cn.picoxr.com/document/distribute/create-a-developer-account/)；[本地] `pico-dev-account.md` 第 13 行 |
| 双区注册、首步选区域 | 中国区 `developer-cn.picoxr.com`（运营主体海南创见未来科技有限公司）选「中国大陆」；海外区 `developer.picoxr.com`（Pico Immersive Pte. Ltd.，新加坡）选「其他地区」（含港澳台）；区域选定后控制台/分区/结算/审核标准随之确定 | 【官方明文】[注册开发者帐号](https://developer-cn.picoxr.com/document/distribute/create-a-developer-account/)；[本地] `pico-dev-account.md`「两套开发者平台」表 |
| 中国区注册凭证 | **手机号创建 PICO 账号**；PICO 隐私政策明确手机号码是履行网络实名制要求的必要信息；注册流程：选区域 → 勾选同意《PICO 开发者平台使用条款》→ 注册 → 按页面完成（账密登录/忘记密码） | 【官方明文】[注册开发者帐号](https://developer-cn.picoxr.com/document/distribute/create-a-developer-account/)；[本地] `pico-dev-account.md` 账号表（引[隐私政策](https://developer-cn.picoxr.com/agreement/)） |
| Vibe Lab 无需组织认证 | 分发页卡片原文：「**无需组织认证即可提交，审核快速，作品 24 小时内与用户见面。**」Vibe Lab 创作者后台用 PICO 开发者账号登录即可 | 【官方明文】[分发页](https://developer-cn.picoxr.com/distribute/)（页面 i18n 字符串 `official_website_distribute_vibe_launch_description` 逐字）；[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)「第 1 步：准备 PICO 开发者账号」 |
| 组织认证仅 Store 付费需要 | 要在 PICO Store 正式上架/收费才需创建组织并完成主体认证：个人凭身份证（审核约 1 个工作日），企业需统一社会信用代码/营业执照 + 对公验证；2025-04 起个人可自助付费分发 | [本地调研] `pico-dev-account.md` 第 14–15 行（引[管理组织](https://developer-cn.picoxr.com/document/distribute/create-organization/)、[分发概览](https://developer-cn.picoxr.com/document/distribute/app-distribution-overview/)） |
| 登录入口 | Web 创作者后台：`https://developer-cn.picoxr.com/vibelab/myapp`（未登录访问 `/api/vibelab/list` 返回 `10006 please login first`）；菜单中「Vibe Coding 指南」跳转 PICO CLI 文档 | 【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)；[本地] `creator-platforms.md` 第 33 行（API 实测） |
| CLI 登录 | `pico-release-cli-cn` 走本地认证（keytar 存凭据，`.vibelab/` 不存认证信息）；官方博客描述 CLI/Agent 流程「在浏览器里用豆包账号登录一次，之后上传、生成素材都不用再登」（CLI 0.7.0+ 的 SGS/上传链路） | 【CLI 0.1.16】README「Data, Privacy, and Security」；【官方明文】[Vibe Lab AI Workflow 博客](https://developer-cn.picoxr.com/blog/vibelab-ai-workflow/) |

### 1.2 区域限制

- **当前可提交通道固定为中国大陆**：发布指南标题即《PICO Vibe Lab 平台作品发布指南（中国大陆用户）》；表单「目标发布地区固定为中国大陆」；我的作品列表展示「发布地区：中国大陆」。【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)
- 工具链分区：中国区 CLI 包名 `@picoxr/pico-release-cli-cn`（command `pico-release-cli-cn`）；`@picoxr/pico-cli@1.0.0` 的工具注册表中同时存在 `pico-release-cli-cn`（regions `["cn"]`，pin 0.1.16）与 `pico-release-cli-row`（rest-of-world），但前期调研实测美国区提交通道暂不可用。【CLI 0.1.16 / pico-cli 1.0.0 包内 shrinkwrap】；[本地调研] `creator-platforms.md` 第 38、51 行（row 可用性待复核，见 §10）。
- 中国区内容合规（实名/防沉迷/内容检测等）同样适用于 Vibe Lab 作品；头显客户端有年龄与地区拦截文案并集成 PICO 账号实名/防沉迷与家长控制。[本地调研] `creator-platforms.md` 第 39 行（真机 APK 字符串核验）；内容准则见 §7.4。

### 1.3 Space Program 参赛主体（与 Vibe Lab 联动）

- 中国区赛面向中国区 XR 开发者；**每支队伍（含组长）最多 4 人**；学生团队在「最佳创意创作者」奖优先。【官方明文】[赛事官网 FAQ](https://spaceprogram-cn.picoxr.com/)（静态 HTML 中 `faq-item` 原文：「可以。每支队伍（含组长）最多 4 人。如果你是学生团队，"最佳创意创作者"奖项会优先考虑学生团队的作品。」）
- 赛规 PDF：多人团队须指定 1 名联系人/团队代表，其报名信息视为有效送达；每位获奖团队成员都需提供**姓名 + 身份证号**（PICO 代扣代缴个人所得税）。【官方明文】[赛规 PDF 第 6–8 页](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf)
- 赛事规则要求参赛者年满 18 周岁的说法见于本机调研（并称来自赛规 + 客户端年龄拦截），但本次对 8 页规则 PDF 的全文提取与赛事首页静态文本均未检出「18 周岁」明文 → **列入待复核 #3**。全球 Devpost 赛区明确要求 18+ 且代表须为合格地区居民（中国大陆不在合格地区）。[本地调研] `creator-platforms.md` 第 39、191 行；`pico-contests.md` 第 97 行。
- 「赛事报名手机号与 PICO 开发者账号需匹配」仅见于本机调研转述，本次官方页面/PDF 未检出明文 → **待复核 #2**。[本地] `creator-platforms.md` 第 95 行。
- 合规排除：直接参与办赛的主办/承办人员、评审及其直系亲属排除；入选作品授予 PICO 全球、免费、非独占、可转授权的使用许可（至著作权保护期届满）。【官方明文】[赛规 PDF 第 7 页](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf)；[本地] `creator-platforms.md` 第 196 行。

---

## 2. 仓库形态、Commit 锁定与两条提交路线

### 2.1 仓库硬结构（网页表单与云打包共同要求）

| # | 规则 | 来源 |
| --- | --- | --- |
| R1 | 作品源码托管在 **GitHub**；仓库地址格式 `https://github.com/{用户名}/{仓库名}`；CLI 正则：`^https://github\.com/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]+(?:\.git)?/?$` | 【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)；【CLI 0.1.16】`Ws` 正则 |
| R2 | 提交**完整 40 位 Commit ID**（`git rev-parse HEAD`）；CLI 校验 `^[0-9a-fA-F]{40}$` 且拒绝全零 SHA `0000000000000000000000000000000000000000`；在 GitHub Commit 列表点复制图标获取；不完整 ID 平台无法取码 | 【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)（「必须填写完整 Commit ID，否则平台无法正确获取源代码」）；[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)（「完整的 40 位 commit id……`git rev-parse HEAD` 获取」）；【CLI 0.1.16】`Ni`/`ki` |
| R3 | **不接受直接上传 APK**；平台基于仓库 + Commit 拉码打包 | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) |
| R4 | **一个仓库只放一个应用；工程根目录就是仓库根目录** | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) |
| R5 | 提交完整 Android Gradle 工程，结构保持导出/创建原样，**不要删改 `gradle/` 目录**；`gradlew`、`gradlew.bat`、`gradle/wrapper/`（含 `gradle-wrapper.jar`）都要提交 | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) |
| R6 | **工程内只有一个 Application module**；根 `build.gradle` 中 `id 'com.android.application' version ... apply false` 是插件声明不计；额外模块只能是 `com.android.library`（如 Unity 的 `xrmanifest.androidlib`） | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)；【CLI/Unity Agent Prompt v1.5】同页附录 2.4 |
| R7 | 产物仅 **APK**；**不支持 AAB 或 Split APK**；工程根执行 release 构建产出唯一一个 release APK；Android Spatial 提交前本地跑 `./gradlew assembleRelease` 确认 | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) |
| R8 | **审核与构建均基于锁定的 Commit**；每次更新需提交新 Commit 并重新审核；赛事「截止前最后一次有效提交」进评审，截止前可反复更新但不得借补正新增参评功能 | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)；[赛规 PDF 第 4–5 页](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf) |
| R9 | 私有仓库需配置平台 **Deploy Key**：表单选「私有仓库」→ 复制平台提供的公钥（标题为 **PICO Vibe Lab**）→ GitHub `Settings → Deploy keys → Add deploy key` 粘贴保存 → 回表单点「已添加公钥」；建议仅该仓库只读权限；**不得把部署私钥写入仓库**；授权拉码不构成软件著作权转让、不要求开源 | 【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)；[赛规 PDF 第 4 页](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf)；【CLI 0.1.16】README |
| R10 | GitHub 单文件 **≤ 100 MB**（超过 50 MB 警告）；超限暂不支持（Unity `libil2cpp.so` 需重点检查），不要自行改用 Git LFS/压缩/拆分 | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) |
| R11 | 包名（applicationId）**不能沿用模板默认值**（如含 `com.UnityTechnologies`/`com.DefaultCompany`/`template`/`com.pico.*.template`）、不能与其他应用相同；**首次提交前定好，之后不要再改**——改包名等于另一个应用，已安装用户收不到更新 | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) |
| R12 | 不要在 `gradle.properties` 中指定 `org.gradle.java.home` | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) |

**本机实证的仓库形状（模板应复刻）**：GazeDrop 主仓的 Gradle 根在 `android/` 子目录（含 `settings.gradle.kts`、`build.gradle.kts`、`gradle.properties`、`gradlew(.bat)`、`gradle/wrapper/`、单一 `app/` module、`vibelab.yaml`）；为满足 R4，团队导出了**单应用提交仓**（把 `android/` 内容提升为仓库根、移除本地调试签名与综合仓旧配置），以 Git Bundle 留档，干净克隆用 JDK17 + Gradle 8.13 + AGP 8.13.2 跑通 46 项任务。[本地] `/Users/ln/Developer/Personal/gazedrop-xr/android/`（`gradle-wrapper.properties` 为 `gradle-8.13-bin.zip`；`gradle/libs.versions.toml` 中 `agp = "8.13.2"`；`app/build.gradle.kts`：`compileSdk=35`、`minSdk=32`、`targetSdk=35`、Java/Kotlin target 11）；`creator-platforms.md` 第 223、235 行。

### 2.2 两条提交路线

**路线 A（推荐主路径）：网页表单 + 平台云打包**

1. 本人登录 `https://developer-cn.picoxr.com/vibelab/myapp` →「发布作品」→ 创建新作品（草稿可「继续编辑」）。
2. 填基本信息（§4）、上传物料（§5）、保存草稿。
3. 提交审核：填仓库 URL + Commit ID + 可见性 + 技术栈等；Android Spatial/Unity 触发云端拉码打包校验，成功后进入人工审核；失败在作品列表/详情页「拒绝原因」看错误日志，可把日志直接丢给 AI Agent 定位。
4. 站内信接收审核通过/拒绝/下架通知；拒绝后「重新提交」。

【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/) 第 2–4 步。

**路线 B：`pico-release-cli-cn` 命令行（CI/批量/Agent 备选）**

- 安装：`npm install -g @picoxr/pico-release-cli-cn@latest --registry https://registry.npmjs.org`（要求 Node.js ≥ 20、Git）；或经 `pico-cli tool list --format json` 解析区域真实可执行名（`@picoxr/pico-cli@1.0.0` 工具注册表 pin `@picoxr/pico-release-cli-cn@0.1.16`，`nodeRange: ">=20"`）。【CLI 0.1.16】README；【本地】`/tmp` 抓取的 npm 包（证据已固化于本文件引用）。
- 五步工作流：`init`（生成 `vibelab.yaml` 并配置 `.gitignore`；`--from-app <id>` 拉取已有应用配置；`--force` 覆盖）→ `add`（校验配置/资产/本地 Git HEAD，新应用创建云端草稿并回写 `app.id`，私库引导 Deploy Key）→ 推送源码与 `vibelab.yaml` 到 GitHub → `commit`（保存配置与 SHA 到可编辑草稿，自动区分资料/版本更新，返回 `preview_url`）→ 浏览器打开 `preview_url` 预览并接受必要协议 → `push --wait --interval 10s --timeout 30m` 提交构建审核 → `state <app_id> --watch` 轮询。【CLI 0.1.16】README Commands。
- 全局 `--json`（成功 `{"ok":true,"data":...}`，失败 stderr `{"ok":false,"error":{"code","message","action","details?"}}`）；`-y/--yes` 跳过确认。退出码：0 成功 / 2 参数或配置无效 / 3 登录缺失或过期或签名失败 / 4 临时网络 / 6 当前状态业务拒绝 / 8 资产上传失败 / 9 审核拒绝或构建失败 / 10 等待超时 / 130 用户取消等。【CLI 0.1.16】README Exit Codes。
- CLI 本地文件：`vibelab.yaml`（可提交 Git）、`.vibelab/state.json`（app id/version id/草稿/资产 URI）、`.vibelab/cache.json`（资产 SHA-256→远程 URI 缓存）；`.vibelab/` 自动加入 `.gitignore`。【CLI 0.1.16】README Local Files。
- 注意：本机当前 shell **未安装** `pico-cli`/`pico-release-cli-cn`（2026-12-04 `which` 实测无）；网页表单路线不依赖本地 CLI，是当前更稳主路径。[本地] `creator-platforms.md` 第 51、240 行。

### 2.3 技术栈与自动审核范围

| `tech_stack`（表单中文） | CLI yaml 枚举 | 云打包 | 审核路径 |
| --- | --- | --- | --- |
| Android Spatial | `android_spatial` | **是**（云端 Gradle 打包 + 自动化校验） | 自动审核（打包验证）→ 人工审核 |
| Unity | `unity` | **是**（仅构建 launcher 模块；须先导出为 Android Gradle 工程） | 自动审核 → 人工审核 |
| UE | `ue` | 否 | 仅人工审核；官方建议在 GitHub README 写清安装包获取方式 |
| Godot | `godot` | 否 | 仅人工审核；同上 |
| 其他（手动输入 ≤10 字符） | `custom`（CLI 允许自定义串 ≤20 字符） | 否 | 仅人工审核；同上 |

【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)「技术栈选型注意」；[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) 首段；【CLI 0.1.16】`Ne=["android_spatial","unity","ue","godot"]` + custom 校验。
> 团队先例 `neon-coaster-xr` 使用 `tech_stack: webxr_android_hybrid`（Three.js/WebXR + 薄 Android 壳）：该串长度 20，恰好满足 CLI custom ≤20，但**不满足网页表单「其他手动输入 ≤10 字符」口径**；且按中国 Space Program 官方规则 PDF（2026-12-04 核对），赛事设三条赛道、规则另定义四种作品类型；纯 WebXR 网页不属于四种作品类型任一 SDK 形态，能否参评需官方确认（可先以 Vibe Lab hybrid 上架收 Star）。[本地] `/Users/ln/Developer/Personal/neon-coaster-xr/android/vibelab.yaml`；`creator-platforms.md` 第 226、428 行（待复核 #8）。

---

## 3. 云构建工具链、依赖与二进制合规

### 3.1 Android Spatial（Kotlin）工具链硬口径

| 项 | 要求 | 来源 |
| --- | --- | --- |
| 云端 JDK | **JDK 17** | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)「云端用 JDK 17 构建；本地 JDK 版本不限，工程内 Java/Kotlin 目标版本和 toolchain 不要高于 17」 |
| Gradle wrapper | **8.13**（`gradle/wrapper/gradle-wrapper.properties` 的 distributionUrl 指向 `services.gradle.org` 官方地址） | 【官方明文】同上；本地实证 `gazedrop-xr/android/gradle/wrapper/gradle-wrapper.properties` = `gradle-8.13-bin.zip` |
| AGP | **8.13.x**（团队实测 8.13.2 云口径本地构建通过） | 【官方明文】同上；[本地] `gazedrop-xr/android/gradle/libs.versions.toml` `agp = "8.13.2"` |
| compileSdk / targetSdk | **35 或 36** | 【官方明文】同上 |
| minSdk | **不高于 35**（团队项目用 32；PICO Spatial SDK 6.x 实践 minSdk 32） | 【官方明文】同上；[本地] 三份 yaml `min_sdk: 32` |
| Java/Kotlin 字节码目标 | ≤ 17（团队 GazeDrop 用 11，安全） | 【官方明文】同上；[本地] `gazedrop-xr/android/app/build.gradle.kts` `sourceCompatibility/targetCompatibility = VERSION_11`、`jvmTarget = "11"` |
| NDK / CMake | 仅工程含 C/C++ 源码时需要；推荐**不声明 `ndkVersion`**（用 AGP 默认）或声明 **`27.2.12479018`**；CMake **3.22.1**（不写即默认）；只含预编译 `.so`（含第三方 AAR 内）不受此限 | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) |
| ABI | **仅 `arm64-v8a`**（拒绝纯 32 位；Unity 多架构暂不支持） | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)（Unity 段「目标架构仅勾选 arm64-v8a」）；[本地] `pico-space-pro-kit/docs/DISTRIBUTION_AND_STORE.md` 第 80 行 |
| 开发环境建议 | 推荐用 PICO CLI 创建/管理工程（安装 PICO CLI 需 Node.js ≥ 20、Git、一个命令行 AI Agent）；Android Spatial 不强制 Android Studio，需要完整工具链时推荐 **Android Studio 2025.1.x** | 【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) 末「开发环境建议」 |

### 3.2 依赖仓库白名单

- 所有依赖必须可从**公开 Maven 仓库**拉取，不依赖私有凭据、内网源或本机 Maven 仓库；**不要使用 `mavenLocal()`**。【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)
- Android Spatial 工程的仓库基线（官方 CLI/模板自检口径）：`google()`、`mavenCentral()`、`gradlePluginPortal()`，以及 PICO SDK 的 **`https://artifact.bytedance.com/repository/Volcengine`**（原文：「PICO Spatial SDK 依赖从公开仓库 https://artifact.bytedance.com/repository/Volcengine 拉取，保持 PICO CLI 模板默认配置即可」）。【官方明文】同上；同页 Unity Agent Prompt 2.6「仓库只允许 `google()`、`mavenCentral()`、`gradlePluginPortal()` 与工程内 `flatDir`；出现私有仓库或需凭据的地址 → 停止」。
- 团队当前 PICO Spatial SDK 实践坐标：`com.pico.spatial:bom:6.3.4`（NetSight/GazeDrop/HoloVoice 清单 `spatial.sdk`）；使用实验 API 时 Manifest 需 `<meta-data android:name="pico.spatial.use_experimental_api" android:value="1" />`（SDK 6.3.4+ 强制）。[本地] 三份 `vibelab.yaml` 的 `spatial.sdk`；`/Users/ln/Developer/Personal/pico-space-pro-kit/docs/DISTRIBUTION_AND_STORE.md` 第 75 行。
- `settings.gradle.kts` 中 `RepositoriesMode.FAIL_ON_PROJECT_REPOS` 与上述仓库配置是模板默认形态（GazeDrop 实证）。[本地] `gazedrop-xr/android/settings.gradle.kts`。

### 3.3 Node 与构建时工具禁令

- **构建过程不能调用 Node 等其他工具**；需要 Node 构建的内容（如网页/前端/Three.js 产物）必须先在本地构建好，把产物提交到工程里。【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)
- 不支持构建时需要 **PICO Spatial Editor** 的模块；用空间编辑器制作的 3D 内容，在本地执行 `pico-cli editor pack` 打包，把生成的 `<名称>.bundle` 和 `<名称>.scenes.json` 放在 `app/src/main/assets/` 下，并按 PICO 文档在 `build.gradle` 为 bundle 配置 `noCompress`。【官方明文】同上。

### 3.4 禁止入库内容与签名

**不得提交**（官方原文清单）：

- `local.properties`；
- 任何密钥、token 等敏感信息，**包括用于访问仓库的部署私钥**；
- keystore、签名密码；APK 由 Vibe Lab 创作者平台**统一签名**。

签名配置细则：

- Android Spatial 工程的构建脚本中**不要配置 release 签名**；如果保留了签名配置，**必须保证签名文件不存在时构建仍能成功**。【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)
- Unity 导出工程的 release 构建默认引用 debug 签名配置（导出模板自带），保持原样；Player Settings > Publishing Settings 中**不要启用 Custom Keystore**（`androidUseCustomKeystore=0`）。【官方明文】同上 + 同页 Player Settings 核对表。
- 团队补充红线（实践）：不提交 `.env`、个人 QA 原图、配对码、keystore、release 签名配置；通知/验证码类功能做内容脱敏。[本地] `creator-platforms.md` 第 236、241 行。
- 注意：本地调试签名 APK 仅用于真机评审；Vibe Lab 云端签名后的 APK 与本地签名不同，包名/versionCode 口径一次对齐（平台会覆写 Unity 的 versionCode）。[本地] `pico-space-pro-kit/docs/DISTRIBUTION_AND_STORE.md` 第 128–131 行。

### 3.5 16 KB 页对齐与原生库合规

- 目标：APK 内 `lib/arm64-v8a/` 下**每个 `.so` 为 ELF64 AArch64**，且所有 LOAD segment 对齐 **≥ 0x4000（16 KB；`0x10000` 等更大对齐也合法）**；另做 `zipalign -c -P 16 -v 4 <apk>`。推荐 AGP 8.5+ 与 NDK r27+，`useLegacyPackaging = false`（即 `extractNativeLibs="false"`）保持未压缩页对齐打包。【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/) 内嵌《Unity 工程导出与 IL2CPP 预编译 Agent Prompt v1.5》硬性规则 6 与第五步；[本地] `pico-space-pro-kit/docs/DISTRIBUTION_AND_STORE.md` 第 81 行（称 Vibe Lab 与 Android 16 审核脚本 `Validate-VibeLabApk.py` 核验）；`netsight-mr/docs/CONTEST_SUBMISSION_KIT.md` 第 29 行（`p_align >= 0x4000`、`useLegacyPackaging = false` 实证）。
- **证据边界（重要）**：官方要求页正文的 Android Spatial 工具链清单未把 16KB 列为云打包硬失败项；同页 Agent Prompt 的内置矩阵为 `page_size_policy: warn`，注释写明「warn = 当前已确认 4 KB 页的 PICO 目标（现役 PICO 设备与模拟器实测 PAGE_SIZE 4096）；enforce = 目标明确包含 16 KB 页设备或适用分发政策要求时」，warn 下低于 0x4000 只记警告不中止。但零售 **PICO Space Pro 为 PICO OS 6.3.0 / Android 16 / SDK 36**，Android 16 生态与平台审核脚本趋势指向 16KB 强制；**Starter 校验器按 `enforce`（硬红线）实现**，并在报告中区分「官方当前 warn 口径」与「模板自检 enforce 口径」。该平台云端是否对 Android Spatial 包硬卡 16KB → **待复核 #4**。[本地] `creator-platforms.md` 第 32、238 行。
- 两套图标规范不可互相替代：投稿表单/赛事要 1024×1024 **JPG 位图**（≤4MB）+ 海报；包体启动器要 **`PXRC-Package-R1001` 三层 1024×1024 PNG 立体图标**（2–3 图层：1 层不透明背景 + 1–2 层前景，Display P3，内切圆背景 `alpha=255`/`circleMinA==255`，轮廓 SDF 由 PICO 工具链生成，禁止手工硬画静态高光投影）。[本地] `creator-platforms.md` 第 238 行；`netsight-mr/docs/CONTEST_SUBMISSION_KIT.md` 第 47 行；`pico-space-pro-kit/docs/DISTRIBUTION_AND_STORE.md` 第 82–85 行。

### 3.6 Unity 路线差异（Starter 暂不实现，仅备规则）

- 只接受本地把 Unity 项目**导出为 Android Gradle 工程**后提交，不接受 Unity 工程本身；导出 Gradle 工程**单独建仓**，导出目录不得放在 Unity 工程内。
- Unity 编辑器 **Unity 6（6000.x）及以上**（推荐 LTS；`6000.0` 需 `6000.0.38f1+` 补丁；低于 Unity 6 不予构建）；Scripting Backend **IL2CPP**；目标架构仅 **arm64-v8a**（`AndroidTargetArchitectures=2`）；Debug Symbols 保持关闭（`unity.debugSymbolLevel=none`）；`targetSdk` 35/36（Unity 6000.x 默认 36）；minSdk ≥ 26（PICO Unity SDK 6.x 要求 ≥29）。
- IL2CPP 须本机预编译后随工程提交：`unityLibrary/src/main/jniLibs/arm64-v8a/libil2cpp.so`；平台构建时不编译 IL2CPP、工程构建也不应触发；`Il2CppOutputProject/` 中间产物无需提交；第三方 native 插件以预编译 `.so`/AAR 提交；导出工程自带 CMake 胶水层由平台编译。
- 不要在 Unity Preferences 自行替换 NDK/Gradle；指向本机 Unity 安装目录的路径保持原样；预留 ≥15 GB 磁盘。
- 完整 Agent 操作契约（含 `.vibelab-prebuilt.json` schema、交换 journal 状态机）见官方要求页附录。【官方明文】[提交要求](https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/)（页面内嵌 Prompt v1.5，版本标注 2026-10-19）。

---

## 4. `vibelab.yaml` 完整 Schema

`vibelab.yaml` 是 `pico-release-cli` 的清单文件（CLI 常量 `K="vibelab.yaml"`），顶层三段 `app` / `version` / `build`；团队实践另加 `spatial` 段（CLI zod 默认剥离未知键，`spatial` 与 `build` 扩展字段供团队 CI/校验器使用，不影响 CLI 提交）。以下逐字段给出**网页表单规则**与 **CLI 0.1.16 机器契约**两套口径；`tools/vibelab_rules.json` 同时编码两者。

### 4.1 `app` 段

| 字段 | 类型 | 必填 | 限制 / 枚举 | 来源 |
| --- | --- | --- | --- | --- |
| `app.id` | string/number/null | 否（`add` 后回写） | 正整数 App ID；CLI 接受字符串/数字/null，trim 后须匹配 `/^[1-9]\d*$/` | 【CLI 0.1.16】`zs` |
| `app.name` | string | 是 | trim 后 1–**50 字符**（CLI `Oe("App name",50)`；网页表单「不超过 50 个字符」） | 【官方明文】发布指南字段表；【CLI 0.1.16】`f.nameMaxLength=50` |
| `app.slogan` | string | 是 | 1–**80 字符** | 同上，`sloganMaxLength=80` |
| `app.description` | string | 是 | 1–**1000 字符**；Markdown 仅支持 **H1/H2/H3、加粗、有序列表、无序列表、超链接、代码块**（其余 Markdown 语法不支持） | 【官方明文】发布指南物料表原文；【CLI 0.1.16】`descriptionMaxLength=1000` |
| `app.tags` | string[] | 是 | **网页表单：多选，最多 10 个**；默认字典 10 类（见 §4.4），可自定义且**每个自定义标签 ≤10 字符**。**CLI yaml 契约（0.1.16）：数组经去重后必须恰好 1 个、且必须是 11 个预设键之一**（`tagMaxCount:1`，zod refine「Only 1 content tag is allowed」） | 【官方明文】发布指南物料表；【CLI 0.1.16】`Xs`/`f.tagMaxCount=1`/`Y` |
| `app.category` | string | 是 | 网页表单单选：**应用 / 游戏**；CLI 枚举（小写）：**`application` | `game`**（本地旧清单出现 `Games` 大写，不符合 CLI 枚举） | 【官方明文】发布指南字段表；【CLI 0.1.16】`de=["game","application"]` |
| `app.icon` | string（本地路径或 `uri:<远程>`） | 表单选填 | **1024×1024，JPG/JPEG ≤4 MB**（网页表单仅列 jpg/jpeg；CLI 资产校验接受 `.jpg/.jpeg/.png` 且用 sharp 校验实际内容与**精确尺寸 1024×1024**、`maxBytes=4*1024*1024`）；包内另需 R1001 三层图标（§3.5） | 【官方明文】发布指南物料表；【CLI 0.1.16】`Rt.icon`/`Yi` |
| `app.landscape` | string | 表单必填 | **2560×1440（16:9），JPG/JPEG ≤5 MB**；CLI 接受 JPG/PNG、精确尺寸、`maxBytes=5 MiB` | 【官方明文】发布指南物料表；【CLI 0.1.16】`Rt.landscape` |
| `app.detail_images` | string[] | 是 | **1–7 张**，每张 2560×1440、≤5 MB；网页表单允许 **jpg/jpeg/png**；CLI 逐张精确尺寸校验；`detailImageMinCount=1, detailImageMaxCount=7` | 【官方明文】发布指南物料表；【CLI 0.1.16】`Rt.detail_image` |
| `app.videos` | `{file, cover}[]` | 否（选填，强烈建议） | **最多 3 个**；每项 `file` 为 `.mp4`、`0 < size ≤ 500 MB`（CLI 校验 MP4 `ftyp` 魔数）、分辨率 **1080p 或 1440p**；`cover` 为 JPG/PNG、2560×1440、≤5 MB（网页表单：封面 jpg/jpeg/png ≤5MB；平台自动截取视频第一帧作封面、可手动修改）；CLI schema 中 `videos` 默认 `[]` | 【官方明文】发布指南物料表 + 上传位置说明；【CLI 0.1.16】`qs`/`Rt.video`/`Rt.video_cover`/`videoMaxCount=3` |
| `app.languages` | — | — | 团队部分清单/物料提及中英文本地化；**官方表单字段表与 CLI schema 中无独立 languages 字段**（语言通过文案与包内资源体现）→ 模板可保留为团队扩展，校验器不强制 | [本地] 调研中字段归纳 `creator-platforms.md` 第 64 行；【CLI 0.1.16】schema 无此字段（zod 剥离） |

资产路径约定（CLI）：本地相对路径由 CLI 读取并上传；以 `uri:` 开头的值表示已上传的远程资产，不再读盘/上传。【CLI 0.1.16】README Configuration。

### 4.2 `version` 段

| 字段 | 类型 | 必填 | 限制 | 来源 |
| --- | --- | --- | --- | --- |
| `version.name` | string | 是 | 1–**50 字符**，例如 `V1.0.0`/`1.0.0`；**在 Vibe Lab 面向用户展示**；在架后列表展示「在架版本名称」 | 【官方明文】发布指南字段表；【CLI 0.1.16】`versionNameMaxLength=50` |
| `version.notes` | string | 是 | 1–**1000 字符**，介绍本次版本更新内容 | 【官方明文】发布指南字段表；【CLI 0.1.16】`versionNotesMaxLength=1000` |
| `version.contact_email` | string | 否 | 须为合法邮箱（CLI 正则）；**UTF-8 字节 ≤155**；空串清除 | 【CLI 0.1.16】`contactEmailMaxBytes=155`、`Li` 邮箱正则 |
| `version.review_notes` | string | 否 | 给审核员的测试说明；**≤1000 Unicode 字符**（按 code point 计）；空串清除 | 【CLI 0.1.16】`reviewNotesMaxLength=1000` |

提交场景条件（官方表单）：新作品发布要求所有必填字段合规；**版本更新**要求「GitHub 仓库地址 / Commit ID 至少一项变更，且版本名称与前序版本不一致」；**修改在架版本信息**要求对外展示信息至少一条与在架版本不一致（仓库地址与 Commit 不变）。【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/) 提交条件表；CLI 草稿类型码 `ce={0:"-",1:"Info Update",2:"Version Update"}`。

### 4.3 `build` 段

| 字段 | 类型 | 必填 | 限制 / 枚举 | 来源 |
| --- | --- | --- | --- | --- |
| `build.repo_url` | string | 是 | 见 R1 GitHub URL 正则 | 【CLI 0.1.16】`Ws` |
| `build.repo_visibility` | string | 是 | `public` \| `private` | 【官方明文】发布指南字段表；【CLI 0.1.16】`pe=["public","private"]` |
| `build.commit_sha` | string | 否 | 40 位十六进制非全零 SHA；**省略时 CLI 使用本地 Git HEAD**（`add` 读取当前 Git HEAD） | 【CLI 0.1.16】`Ni`/`ki`；README「commit_sha: omitted to use the local Git HEAD」 |
| `build.tech_stack` | string | 是 | 预设枚举 `android_spatial` \| `unity` \| `ue` \| `godot`；或自定义串 **≤20 字符**（CLI）。网页表单口径：Android Spatial / Unity / UE / Godot / 其他，**「其他」手动输入 ≤10 字符** | 【官方明文】发布指南字段表；【CLI 0.1.16】`Ne`/`customTechStackMaxLength=20` |
| `build.ai_tool` | string | 是 | 预设 **`Claude Code` / `Codex CLI` / `Cursor` / `GitHub Copilot` / `Trae CLI`**（CLI 数组顺序；网页表单顺序为 Claude Code / Codex CLI / Cursor / Trae CLI / GitHub Copilot）；或自定义值 **≤20 字符**（CLI）；网页表单「其他」手动输入 **≤10 字符**。**必填、单选、面向用户展示、必须真实** | 【官方明文】发布指南字段表；【CLI 0.1.16】`J`/`customAiToolMaxLength=20`；[官方] 赛事官网「已支持 Claude Code / OpenAI Codex / Cursor / Trae / GitHub Copilot」 |
| `build.ai_model` | string | 是 | 非空自由文本（如 `doubao-seed`、`gemini-...`）；网页表单为**必填单选 + 支持模糊搜索、尽量选择已有模型，也可输入自定义模型名称**；面向用户展示 | 【官方明文】发布指南字段表；【CLI 0.1.16】schema `ai_model: string().min(1)` |
| `build.features` | string[] | 是 | 至少 1 项；枚举 9 值（§4.5）；`none` 不得与其他项组合；自动去重 | 【官方明文】发布指南字段表（中文标签）；【CLI 0.1.16】`B`/`qi` 平台码 |
| `build.teammates` | string[] | 否 | **最多 3 个**；名字非空、去重；CLI 每个 ≤**20** 字符；网页表单每个 ≤**10** 字符、可填 Discord 队友 | 【官方明文】发布指南字段表；【CLI 0.1.16】`teammateMaxCount=3, teammateMaxLength=20` |
| `build.working_dir` | string | 团队扩展 | 云构建工作目录（单应用仓根即 `.`；主仓 Gradle 在 `android/` 时应为 `android`）。**CLI 0.1.16 schema 无此字段**（团队 `pico-release`/自检工具使用） | [本地] 四份 `vibelab.yaml`；`creator-platforms.md` 第 64 行 |
| `build.command` | string | 团队扩展 | 构建命令，团队模板统一 `"./gradlew assembleRelease"` | [本地] `gazedrop-xr/android/vibelab.yaml` 第 34 行 |
| `build.apk_path` | string | 团队扩展 | 产物相对路径，统一 `app/build/outputs/apk/release/app-release.apk`，须与实际构建产物一致 | [本地] 同上第 35 行 |
| `build.abi` | string[] | 团队扩展 | `["arm64-v8a"]` | [本地] 同上第 36–37 行 |
| `build.min_sdk` / `compile_sdk` / `target_sdk` | number | 团队扩展 | 团队当前 `32 / 35 / 35`；规则上限见 §3.1（min ≤35；compile/target ∈ {35,36}） | [本地] 同上第 38–40 行 |
| `build.page_size_kb` | number | 团队扩展 | `16`（16 KB 页对齐声明） | [本地] 同上第 41 行 |

### 4.4 内容标签字典（`vibelab_server_vibe_app_tag_*`）

官方 CLI 0.1.16 内置的 **11 个预设键与中文标签映射**（bundle 内 `j` 字典逐字）：

| YAML 键 | CLI 中文标签 | 网页表单默认字典大类 |
| --- | --- | --- |
| `vibelab_server_vibe_app_tag_utility` | 实用工具 | 实用工具 |
| `vibelab_server_vibe_app_tag_productivity` | 办公效率 | 办公效率 |
| `vibelab_server_vibe_app_tag_education` | 教育学习 | 教育学习 |
| `vibelab_server_vibe_app_tag_social_lifestyle` | 社交生活 | 社交生活 |
| `vibelab_server_vibe_app_tag_media_entertainment` | 影音娱乐 | 影音娱乐 |
| `vibelab_server_vibe_app_tag_strategy` | **策略解谜** | 策略 |
| `vibelab_server_vibe_app_tag_role_playing` | 角色扮演 | 角色扮演 |
| `vibelab_server_vibe_app_tag_casual_puzzle` | 休闲益智 | 休闲益智 |
| `vibelab_server_vibe_app_tag_action_shooter` | 动作射击 | 动作射击 |
| `vibelab_server_vibe_app_tag_competitive` | 竞技娱乐 | 竞技娱乐 |
| `vibelab_server_all_apps_type_other` | 其他 | （字典外兜底；CLI 提示「当有具体标签适用时避免选 other」） |

来源：【CLI 0.1.16】`Y` 数组与 `j` 映射（`dist/src/cli/main.js`）、README Configuration「Allowed `app.tags` values」；网页表单 10 大类来自【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/) 物料表。

**对本机四份清单的勘误（Starter 校验器应报错/警告）**：

- `gazedrop-xr`、`netsight-mr` 使用 `vibelab_server_vibe_app_tag_utilities`（复数）——**不在官方 11 键内**，正确键为 `..._utility`（单数）。[本地] 两份 yaml 第 13 行。
- `holovoice-xr` 使用 `vibelab_server_vibe_app_tag_accessibility`——**官方字典无 accessibility 键**；无障碍属性应通过 `features` 与自定义标签（如 `无障碍`/`字幕`，每个 ≤10 字符）表达，或选 `..._utility`。[本地] `holovoice-xr/android/vibelab.yaml` 第 29 行。
- `neon-coaster-xr` 的 `tags` 为自由文本（`WebXR`/`Roller Coaster`/`VR Game`/`MR Passthrough`/`PICO Space Pro`/`Cyberpunk`/`Arcane`，共 7 个）——网页表单允许自定义标签（每个 ≤10 字符；注意 `Roller Coaster` 14 字符、`MR Passthrough` 14 字符、`PICO Space Pro` 14 字符均超限）；CLI yaml 路线则要求预设键。[本地] `neon-coaster-xr/android/vibelab.yaml` 第 10–17 行。
- 网页表单标签总数 ≤10；团队 SOP 建议「2–3 个字典大类 + 3–5 个自定义搜索词」。[本地] `creator-platforms.md` 第 354 行。

### 4.5 特性标签枚举（`build.features`）

| YAML 枚举键 | 平台码（CLI `qi`） | 网页表单中文标签 |
| --- | --- | --- |
| `body_tracking` | 1 | 体感追踪 |
| `hand_tracking` | 2 | 手势追踪 |
| `eye_tracking` | 3 | 视线追踪 |
| `expression_simulation` | 4 | 表情模拟 |
| `avatar` | 5 | Avatar |
| `mixed_reality` | 6 | 混合现实 |
| `mixed_reality_capture` | 7 | 混合现实捕捉 |
| `controller_support` | 8 | 支持手柄 |
| `none` | 9 | 不支持上述特性（**只能单独使用**） |

来源：【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/) 字段表（「特性标签 必填，选择至少 1 项」）；【CLI 0.1.16】`B` 枚举与 `qi` 码表、`va()` 兼容解析（可吃平台码 JSON 数组或枚举名）。
**勘误**：`holovoice-xr` 的 features 含 `microphone`——不在 9 枚举内（麦克风不是表单特性标签；麦克风能力写进简介/版本说明即可）；早期 Neon/HoloVoice 清单曾把长句写进 features（如 `"Real Catmull-Rom spline physics..."`），不符合枚举契约。[本地] `holovoice-xr/android/vibelab.yaml` 第 55–61 行；`neon-coaster-xr/android/vibelab.yaml` 第 35–40 行；`creator-platforms.md` 第 244 行。
**真实性要求**：特性标签必须与真机能力一致并提供降级（眼动核心玩法必须有手柄射线/凝视兜底路径并 QA 验证）；可同时勾多项以获得多重筛选曝光，但不要虚标。[本地] `creator-platforms.md` 第 246 行。

### 4.6 `spatial` 段（团队扩展，PICO Spatial 工程元数据）

```yaml
spatial:
  sdk: "com.pico.spatial:bom:6.3.4"
  containers:
    - id: "GazeDropRadarDeck"      # 容器稳定 ID，对应 Manifest meta-data pico.spatial.windowcontainer.id
      form: "planar"               # planar | stage（CLI/官方表单无此段；团队约定）
      style: "mixed"               # stage 可选：mixed/progressive/full（对应 Manifest style 1/2/3）
  icon_spec: "PXRC-Package-R1001"
  experimental_api: true           # SDK 6.3.4+ 对应 Manifest pico.spatial.use_experimental_api=1
```

来源：[本地] `gazedrop-xr/android/vibelab.yaml` 第 49–60 行、`netsight-mr/android/vibelab.yaml` 第 45–51 行；容器 style 与 Manifest 映射见 `/Users/ln/Developer/Personal/pico-space-pro-kit/docs/DISTRIBUTION_AND_STORE.md` 第 75 行。`form` 取值团队实践为 `planar`/`stage`（NetSight 三容器含 `NetSightMRStage` 为 mixed stage）。

### 4.7 合规 `vibelab.yaml` 最小模板（Starter 应对齐）

```yaml
app:
  name: "My Spatial App"            # <=50 字符
  slogan: "One-line value."         # <=80 字符
  description: >-                   # <=1000 字符；仅 H1-H3/加粗/列表/链接/代码块
    What it does and why it is fun.
  tags:                             # CLI 路线：恰好 1 个官方预设键；网页表单可 <=10 个
    - vibelab_server_vibe_app_tag_productivity
  category: application             # application | game（小写）
  icon: assets/icon-1024.jpg        # 1024x1024 JPG <=4MB（选填）
  landscape: assets/landscape-2560x1440.jpg   # 2560x1440 JPG <=5MB（必填）
  detail_images:                    # 1-7 张 2560x1440 <=5MB
    - assets/detail-1.jpg
  videos: []                        # 最多 3 个 {file, cover}
version:
  name: "V0.1.0"                    # <=50
  notes: "Initial release."         # <=1000
  # contact_email: dev@example.com # <=155 UTF-8 字节，可选
  # review_notes: "Test path: ..." # <=1000 字符，可选
build:
  repo_url: https://github.com/<owner>/<repo>
  repo_visibility: public           # public | private
  # commit_sha: 省略则用本地 HEAD；或填 40 位 SHA
  tech_stack: android_spatial
  ai_tool: Claude Code              # 5 个预设之一或自定义（表单自定义<=10/CLI<=20）
  ai_model: "<真实使用的模型名>"
  features: [eye_tracking, hand_tracking, mixed_reality, controller_support]  # >=1，枚举
  teammates: []                      # <=3，每个 <=10（表单）/20（CLI）字符
  # —— 以下为团队 CI/校验器扩展，CLI 会忽略 ——
  working_dir: "."
  command: "./gradlew assembleRelease"
  apk_path: "app/build/outputs/apk/release/app-release.apk"
  abi: ["arm64-v8a"]
  min_sdk: 32
  compile_sdk: 35
  target_sdk: 35
  page_size_kb: 16
spatial:
  sdk: "com.pico.spatial:bom:6.3.4"
  containers: []
  icon_spec: "PXRC-Package-R1001"
  experimental_api: true
```

---

## 5. 媒体与文案规格总表（校验器直接使用）

### 5.1 物料硬规格（官方表单 + CLI 本地校验）

| 物料 | 必填性 | 数量 | 格式 | 尺寸 | 体积 | 其他 |
| --- | --- | --- | --- | --- | --- | --- |
| 作品图标 `app.icon` | 选填 | 1 | 网页：JPG/JPEG；CLI：JPG/JPEG/PNG（实际内容嗅探） | **1024×1024（精确）** | **≤4 MB**（CLI 常量 4×1024² 字节） | sRGB、去 EXIF 为团队实践；包内另需 R1001 三层 PNG |
| 宽宣传海报 `app.landscape` | **必填** | 1 | JPG/JPEG（CLI 亦接受 PNG） | **2560×1440（16:9，精确）** | **≤5 MB**（5×1024²） | 展示在应用推荐与列表页；Star 转化第一杠杆 |
| 方海报（赛事） | 赛事要求 | 1 | JPG/JPEG | **1024×1024（1:1）** | **≤5 MB** | 赛规 PDF 明确要求宽幅 2560×1440 + 方形 1024×1024 均 JPG ≤5MB；Vibe Lab 表单本身无独立方海报字段（随详情图/物料备用） |
| 详情页截图 `app.detail_images` | **必填** | **1–7 张** | **JPG/JPEG/PNG** | **2560×1440（16:9，精确）** | 单张 **≤5 MB** | 展示在详情页；排序建议「钩子→玩法→特性→多窗口→美术→分享」 |
| 详情页视频 `app.videos[].file` | 选填（强烈建议） | **最多 3 个** | **MP4**（CLI 校验 `ftyp`） | 分辨率 **1080p 或 1440p**（实践 1920×1080 / 2560×1440，H.264，30fps） | 单个 **≤500 MB**（500×1024²）且 >0 | 平台自动截第一帧为封面、可手动改；建议 30–90 秒、前 3 秒无片头 |
| 视频封面 `app.videos[].cover` | 视频项配套 | 每视频 1 | JPG/JPEG/PNG | **2560×1440** | **≤5 MB** | 也可用自动首帧 |

来源：【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)「准备发布物料」规格表与上传位置说明；[赛规 PDF 第 4 页](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf)「VibeLab 素材规范」；【CLI 0.1.16】`Rt` 规格表与 `Yi()` 校验（扩展名、`stat` 大小、sharp metadata 格式与精确宽高、MP4 ftyp 魔数）。
团队物料实证（全部远低于上限并已移除 EXIF）：GazeDrop 图标约 100 KB、宽海报约 357 KB、方海报约 144 KB、详情图约 230 KB、6.2 秒 1080p MP4 约 100 KB。[本地] `creator-platforms.md` 第 228 行。

### 5.2 文案长度与 Markdown 白名单

| 字段 | 上限 | 计数口径 | 格式限制 |
| --- | --- | --- | --- |
| 作品名称 `app.name` | **50 字符** | 表单「字符」；CLI 按 JS string length（UTF-16 码元，BMP 中文 1:1，emoji 占 2） | 建议 12–20 字、品牌名+品类钩子；**赛事前缀不放名称**（放简介首行） |
| 一句话简介 `app.slogan` | **80 字符** | 同上 | 谁+真实场景+Space Pro 独有能力+结果 |
| 应用简介 `app.description` | **1000 字符** | 同上 | Markdown 仅 **H1/H2/H3、加粗、有序列表、无序列表、超链接、代码块** |
| 版本名称 `version.name` | **50 字符** | 同上 | 如 `V1.0.0`，用户可见 |
| 版本说明 `version.notes` | **1000 字符** | 同上 | 本次更新内容 |
| 内容标签 | 数量 **≤10**；自定义每个 **≤10 字符** | 字符 | 预设键见 §4.4 |
| AI IDE 自定义值 | 表单 **≤10 字符**；CLI custom ≤20 | 字符 | 预设 5 选 1 |
| AI 模型 | 无长度上限（必填非空） | — | 预设模糊搜索或自定义真实模型名 |
| 队友 | **≤3 个**；每个表单 **≤10 字符**（CLI ≤20、去重） | 字符 | 可填 Discord 队友 |
| 审核备注 `version.review_notes` | 1000 字符 | Unicode code point（`Array.from`） | 可选 |
| 联系邮箱 `version.contact_email` | 155 | **UTF-8 字节** | 合法邮箱 |

来源：【官方明文】发布指南两张字段表；【CLI 0.1.16】schema 与常量。
> 注意区分：PICO **Store** 正式提审的素材口径不同（详情截图 4–7 张、视频 ≤100 MB、一句话 ≤60 字符、更新日志 ≤8000 字符、安装包 ≤4GB 等，见[应用信息审核标准](https://developer-cn.picoxr.com/document/distribute/app-information-review/)，转引自 [本地] `pico-dev-account.md` 第 17 行）——**不要把 Store 口径套到 Vibe Lab**。

### 5.3 视觉与采集实践（团队 SOP，非平台硬规则）

- 宽海报构图：MR 类用「真实房间透视背景 + 单一主角/钩子动作 + 3–6 字大标题」；标题字号 ≥ 画面高度 6%，保证头显双列 feed 缩略图（约 320 px 宽）与社媒缩略图可读；右下角预留平台 UI 安全区；出钩子版/玩法版两版 A/B。
- 详情图叙事顺序：名场面钩子帧 → 核心玩法 3 步 → Space Pro 独有能力标注（眼动/手势/MR/空间音频）→ 多窗口/数据/成长 → 美术场景 → 分享/成就卡 → 团队与 AI 制作说明。
- 每作品留 2–3 个「15 秒名场面」高光、一条 <3 分钟真实实录（赛事路演片严禁 AI 概念片）；素材采集用头显录屏 + 透视/相机 + 屏摄；音乐用 CC0/授权/自制；AI 生成画面按平台规则标注；出镜人员取得同意。
- 图片统一转 sRGB、移除 EXIF；视频 H.264、前 3 秒无片头；另备 1080×1920、15–45 秒竖切供外站。

[本地] `creator-platforms.md` 第 363–369、259 行；三份 `CONTEST_SUBMISSION_KIT.md` 的 shotlist。

---

## 6. AI IDE 与模型字段（真实性与用户可见）

- 表单中「**AI IDE / 创作工具**」为**必填、单选**，选项：`Claude Code`、`Codex CLI`、`Cursor`、`Trae CLI`、`GitHub Copilot`、`其他`（手动输入 ≤10 字符）；字段说明原文「**在 Vibe Lab 面向用户展示**」。
- 「**主要 AI 模型**」为**必填、单选**，支持模糊搜索、尽量选择已有模型，也可输入自定义模型名称；同样「在 Vibe Lab 面向用户展示」。
- CLI yaml 对应 `build.ai_tool`（预设 5 值或自定义 ≤20）与 `build.ai_model`（必填自由文本）；赛事材料表「创作过程」要求「如使用 AI 工具，填写 AI IDE、主要模型及相关说明；可补充 PICO CLI 使用记录」；赛规明确「**AI 工具的使用规模或模型品牌不单独决定作品得分**」。
- **真实性要求（团队规则）**：每件作品按其**实际生产**工具与模型填写（主力为 Claude Code + 多代理 swarm 时如实记录），保留 journal/提交记录备查；不得为蹭热点虚标模型；同一作品不同阶段工具变化时以最终生产链路为准。本地旧清单中 `ai_tool` 出现过 `Antigravity`/`antigravity`、`ai_model` 出现 `gemini-4-neon-xhigh`/`gemini-pro` 等记录，属各作品实际工具链，但 Starter 模板应让填写者逐项确认。[官方明文] 发布指南字段表；[赛规 PDF 第 3 页](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf)；[本地] `creator-platforms.md` 第 79、245 行。

---

## 7. 审核状态机、回执与常见拒绝原因

### 7.1 作品主状态机（官方附录逐字）

| 主状态 | 辅助文字 | 含义 | 可执行操作 |
| --- | --- | --- | --- |
| 草稿 | 新作品提交 / 版本更新 / 版本信息修改 | 已生成草稿，未提交审核 | 继续编辑（跳转发布表单） |
| 审核中 | 新作品提交 / 版本更新审核 / 版本信息修改 | 已提交，等待审核 | 查看详情（版本详情） |
| 审核拒绝 | 同上三类 | 未通过审核，可按拒绝原因修改后重新提交 | 查看详情 / 重新提交 |
| 在架 | 展示在架版本名称 | 已审核通过，已在 Vibe Lab 展示 | 查看详情 / 下架（弹窗确认） |
| 已下架 | 创作者主动下架 / 用户举报下架 | 用户无法在 Vibe Lab 查看 | 查看详情 / 更新版本 / 删除 |

来源：【官方明文】[发布指南](https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/)「作品状态与操作速查」表。CLI 状态码映射 `Oi={1:"Draft",2:"Reviewing",3:"Rejected",4:"Online",5:"Offline"}`；版本/构建子状态 `C={0:"Unknown",1:"Draft",2:"Reviewing",3:"Rejected",4:"Approved",5:"Build Validating",6:"Build Failed"}`；另有审核协议状态 `xi={0:"Unknown",1:"Pending",2:"Approved",3:"Rejected"}`。【CLI 0.1.16】。

### 7.2 审核流程与回执

- Android Spatial 与 Unity：提交后先**自动化审核**——平台按仓库 + Commit 拉码执行云端打包验证；**打包验证成功后才进入人工审核**；自动化失败可在作品列表/详情页「拒绝原因」按钮查看错误日志，可复制给 AI Agent 定位。UE/Godot/其他：仅人工审核。【官方明文】发布指南「查看自动化审核结果」。
- 审核结果通过**创作者平台站内信**通知（审核通过 / 审核拒绝 / 作品下架等）；CLI `state` 可轮询应用/版本/草稿/审核/拒绝状态与建议下一步；退出码 9 表示审核拒绝或构建失败。
- **上架双回执**：「我的作品」列表出现「已上架/在架」+ 头显内 Vibe Lab 详情页可打开并展示版本名，才算上架成功；本地构建成功 ≠ 提交成功。[本地] `creator-platforms.md` 第 83、251 行（团队此前无任何真实登录/云打包/审核回执，`officialSubmissionMade: false`）。
- 官方营销口径「审核快速，作品 24 小时内与用户见面」；实际审核时长与云打包失败率尚无真实回执 → **待复核 #7**，SOP 建议留 3–5 天缓冲、周二至周四提交。[官方明文] 分发页；[本地] `creator-platforms.md` 第 381、429 行。

### 7.3 Vibe Lab 常见拒绝/失败原因（按证据归类）

**A. 云端自动打包/校验失败（有错误日志，最常见、可自助修复）**——全部来自官方《提交要求》的硬性条款：

1. 仓库结构错误：仓库根不是工程根、存在多个 Application module、提交了 AAB/Split、删改 `gradle/` 或漏提交 wrapper jar/`gradlew`。
2. Commit 问题：Commit ID 不完整/非 40 位/与推送 HEAD 不一致/全零；私有库 Deploy Key 未配置或失效。
3. 工具链不符：Gradle 非 8.13、AGP 非 8.13.x、云端 JDK 非 17 或 Java/Kotlin target >17、compile/targetSdk 不在 {35,36}、minSdk >35、在 `gradle.properties` 指定 `org.gradle.java.home`。
4. 依赖问题：使用 `mavenLocal()`、私有/需凭据仓库、内网源、非公开 Maven；PICO SDK 未走 Volcengine 公开仓库。
5. 构建期调用 Node 等未在云端可用的工具；前端产物未预先构建入库；依赖构建时 PICO Spatial Editor 模块。
6. 签名/密钥：仓库含 `local.properties`、keystore、签名密码、token、部署私钥；Android Spatial 配置了 release 签名且签名文件缺失导致构建失败；Unity 启用 Custom Keystore。
7. 包名问题：沿用模板默认包名、与其他应用重复、首次提交后改包名。
8. 产物问题：根构建未产出唯一 release APK、`apk_path` 与实际不符、仅 32 位 ABI、native 库非 arm64-v8a/ELF 异常。
9. 文件超限：单文件 >100 MB（GitHub 拒绝推送）；素材尺寸/体积/格式不符（CLI 本地预检会拦）。
10. Unity 专项：非 Unity 6 / 非 IL2CPP / 多架构 / 开启符号导出 / 未预编译 `libil2cpp.so` 或平台构建触发 IL2CPP / 导出工程放在 Unity 工程内。

**B. 表单/物料校验拒绝**：名称/简介超长、Markdown 使用白名单外语法、标签超 10 个或自定义标签超 10 字符、特性标签未选、AI 字段缺失、图片尺寸/体积/格式不符、视频超 3 个/超 500MB/分辨率非 1080p-1440p。（CLI `add` 阶段即按 zod + 资产嗅探拦截；网页表单有前端校验，最终以平台为准。）

**C. 人工内容审核拒绝**：适用《中国大陆应用内容准则》（见 §7.4）与平台内容审核；拒绝后详情页可见具体原因，修改后「重新提交」。

> 注意：调研中常被引用的「审核拒绝 6 类（违法、违背公序良俗、有害未成年人、自残、性内容、令人不适）」是 **PICO Story**（AI 沉浸视频）的发布审核分类，**不是 Vibe Lab 应用审核的官方分类**，不得直接写入 Vibe Lab 规则。[本地] `creator-platforms.md` 第 113 行（Story 证据）。

### 7.4 中国大陆内容合规要点（Vibe Lab 作品同样适用）

来源：【官方明文】[中国大陆应用内容准则](https://developer-cn.picoxr.com/document/distribute/content-review-for-mainland-china/)（2026-12-04 抓取全文）：

- 不得含违反国家法律法规内容；不得含毒品、赌博、违法医疗、教唆犯罪等；不得恶意篡改重大历史事件/颠覆人物形象；不得含破坏国家统一元素（滥用国旗、地图不全等）；不得以政治/恐怖争议议题为素材。
- 未成年人保护：不得含未成年人涉性内容；不得描述残缺人体/大量血迹残肢尸体；打斗受伤死亡特效不得表现清晰伤害过程；不得有色情低俗、邪教封建迷信（算命/作法/画符/冥婚等）内容。
- 公序良俗：不得有种族/地域/民族歧视、家暴作弊不良导向、违背伦理、虐待动物、造谣抹黑特定职业群体、歧视女性/残障/特殊人群、宣扬危险行为等。
- 违法信息红线（《网络信息内容生态治理规定》）：反对宪法基本原则、危害国家安全/统一、损害国家荣誉、亵渎英雄烈士、恐怖主义/极端主义、民族仇恨、邪教迷信、谣言、淫秽色情赌博暴力凶杀恐怖教唆犯罪、侮辱诽谤侵害隐私等。
- 隐私与数据：遵守《个人信息保护法》《数据安全法》《网络安全法》等；**须有可正常打开的简体中文隐私政策**（与详情页信息一致），说明处理目的/方式/范围、敏感权限、第三方共享、查询更正删除撤回途径、个性化推荐关闭、账号注销、投诉渠道；敏感个人信息单独同意；不得后台/静默采集、不得超范围/超频率申请权限；传输存储加密；不得未经许可向第三方提供。
- 目标 API 等级 **targetSdkVersion ≥ 23**（Vibe Lab 口径 35/36 自然满足）。
- UGC 功能（文本/图片上传、评论、昵称等）须有过滤机制、投诉举报、封号、联系信息，并**接入内容检测与识别服务**（可选用平台免费服务）；平台会审核该能力，缺失可能拒绝发布到中国商店（Vibe Lab 审核是否同等要求 → 待实测）。
- 游戏类应用不得含广告（书面约定除外）；抽奖/随机抽取须明示规则与概率；不得设计现金奖励运营活动。

---

## 8. PICO Space Program 2026 中国区绑定规则

### 8.1 时间线与赛道（【官方明文】[赛规 PDF](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf) + [赛事官网](https://spaceprogram-cn.picoxr.com/)）

| 节点 | 时间（北京时间 UTC+8） |
| --- | --- |
| 报名启动 | 2026-10-29（线上） |
| 开放作品提交 | 2026-11-25（线上） |
| **报名及作品提交截止** | **2026-12-19 09:00** |
| 评审与初筛 | 2026-12-19 至 12-23 |
| 决赛入围公布 | 2026-12-24（官网时间线卡片「12.24 9:00 决赛入选结果公布」） |
| 线下真机调试 | 2026-12-04 至 12-18，仅周五/六/日，北京/上海/广州字节办公室，每天 3 时段×2 小时、每城每时段 ≤3 组，先约先得 |
| 决赛路演及颁奖 | 2026-12-26，北京大钟寺（交通住宿餐食自理） |

**三条赛道**（官方规则 PDF（2026-12-04 核对））：Spatial 空间应用创作、Unity 空间应用创作、沉浸内容创作。同一作品按主要技术栈和应用形态选择一条赛道，不得同内容跨赛道重复领奖；技术栈或应用形态存在交叉时，由主办方在正式评审前确认赛道归属。

**四种作品类型**（按主要技术栈和应用形态归入赛道；第 3、4 类 Unity XR / Unreal XR 同属沉浸内容赛道）：

1. **Android 空间应用**：使用 Android Spatial SDK 开发的 PICO 空间应用（Kotlin Compose）。
2. **Unity 空间应用**：使用 PICO Unity SDK 的 **PICO Spatial** 开发模式。
3. **Unity XR 应用**：PICO Unity SDK 的 **OpenXR 或 PICO XR** 开发模式（全沉浸）。
4. **Unreal XR 应用**：PICO Unreal SDK / PICO Unreal Integration SDK / PICO Unreal OpenXR Plugin（全沉浸）。

> 团队口径中常说「三赛道」（Spatial / Unity Spatial / 沉浸内容），赛规 PDF「作品类型定义」实际列了 4 种类型（沉浸内容赛道含 Unity XR + Unreal XR）。WebXR 纯网页形态不属于任一 SDK 类型 → 参评资格待官方确认（待复核 #8）。

### 8.2 提交材料与准入门槛

- 所有项目须关联 GitHub 仓库并提交参赛版本 Commit ID；私有仓按官方指引配 Deploy Key（建议只读、密钥走官方渠道、不得写入公开材料）；**GitHub 仓库可以保持私有；提供访问权限不构成著作权转让、不自动要求开源**。
- 材料类别：参赛信息（作品名称、团队及联系人、所属赛道、技术栈、内容分类）；可体验版本（可安装运行的安装包、依赖/账号/测试条件、操作说明）；代码及版本（仓库地址、Commit ID、版本名称、版本说明、构建维护说明）；作品介绍（一句话简介、应用简介、内容标签、特性标签）；平台素材（图标、宣传海报、至少一张详情页图片，按 Vibe Lab 上传规范）；创作过程（AI IDE/模型/说明、PICO CLI 使用记录）；迭代证明（已有/曾获奖作品的历史版本与差异说明）。
- 素材规范（赛规 PDF 逐字）：图标 JPG/JPEG、1024×1024、≤4MB；宣传海报含 **16:9 2560×1440 宽幅图与 1:1 1024×1024 方形图**，均 JPG/JPEG、≤5MB；详情页图片至少 1 张，JPG/JPEG/PNG、16:9、2560×1440、≤5MB；详情视频选填。
- **统一准入门槛（任一不满足不进入正式评分，截止前可修改重提）**：
  1. 可正常安装、启动和退出，适用时可恢复运行；
  2. 核心功能真实可用、能完成主要使用流程，不是静态画面/不可操作界面；
  3. **连续运行 30 分钟无崩溃、卡死或数据丢失**（短时体验可通过重复完整体验验证）；
  4. 无阻断主要流程的严重问题；
  5. 无侵权内容、恶意代码或明显隐私风险；
  6. 按要求提供安装包、介绍、操作说明、GitHub 仓库及对应版本等材料，私有仓满足访问要求。
- 截止前可修改重提，**最后一次有效提交替代旧版本进入评审**；正式评分以该安装包与对应 Commit ID 为依据；截止后补正/兼容修复按主办方统一通知处理，不得借补正新增参评功能。
- 已有作品规则：其他赛事获奖作品（含 PICO 商店年度评选）不得以未迭代同版本重复参评；已在 PICO 商店/VibeLab 发布或被收录的作品，须继续迭代或重大优化后参评，并说明历史发布/获奖情况与版本差异。

### 8.3 评分（100 分六维）

| 维度 | 权重 | 关注点 |
| --- | --- | --- |
| 创新 | 25 | 以创新为核心的用户价值；差异化、新鲜玩法/概念、第一次体验 |
| 功能设计 | 25 | 核心玩法/功能成立且有亮点；内容丰富度与可玩/可用时长；解决真实需求 |
| 界面视觉 | 15 | 画面美观、UI 完整统一、视觉舒适 |
| 交互体验 | 15 | 「这是一款真正的空间应用，**多窗口是基本要求**」；3D 内容/空间交互/空间音频/MR 运用；手柄/手势自然 |
| 完成度 | 10 | 内容完整、闭环、体量充实；**开源、可被其他开发者二次开发有额外加分** |
| 路演表现 | 10 | 决赛路演 |

AI 工具使用规模或模型品牌不单独决定得分；高级空间能力数量不直接决定分数，实际价值计入对应维度。

### 8.4 奖项与 Vibe Lab 发布义务

- 奖项（官网卡片口径，总奖池/硬件福利宣传 **¥462,400+**）：最佳 PICO Spatial 空间应用 2 组各 **¥60,000** + 每组 1 台 PICO Space Pro；最佳 Unity 空间应用 2 组各 **¥20,000** + 设备；最佳沉浸内容创作 2 组各 **¥20,000** + 设备；优秀 PICO Spatial 空间应用 5 组各 **¥10,000**；跨赛道最佳创意创作者 5 组各 **¥10,000**（学生优先）；另含 6 台 Space Pro 与周边。现金奖合计口径 ¥300,000，差额为硬件/资源。【官方明文】[赛事官网](https://spaceprogram-cn.picoxr.com/)；[赛规 PDF 第 6 页](https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf)（奖项表为图片/表格，文本提取仅得「根据第一部分……」引导句，金额以官网卡片与本机调研交叉为准）。
- **Vibe Lab 绑定义务（赛规 PDF 第 6–7 页逐字要点）**：得奖创作者需在 VibeLab 平台（规则注明「暂定名称，以正式上线名称为准」）**以真实信息注册账号并发布获奖作品**；在 PICO 通知期限内完成注册并按要求发布（包括但不限于完整发布作品、**保持作品可下载状态**、配合平台必要的内容标注或展示）；未按期注册/发布，或发布后**擅自删除、下架、隐藏**获奖作品的，PICO 有权要求创作者在收到退款通知之日起 **【15】个工作日内全额退还已发放奖励**；奖励未发放的可直接不予发放；同一作品仅参与一次评审、无法重复获奖。
- 税务：PICO 依法代扣代缴个人所得税，需收集获奖创作者姓名 + 身份证号；多人团队每位开发者均需提供。
- 授权：入选作品 PICO 及关联公司有权在其运营软件平台及推广场景发布、展示、传播、复制、改编及合理使用；授权免费、非独占、可转授权，期限自入选之日至著作权保护期届满，地域全球；尊重署名权。
- **参赛标识前缀**：团队四份参赛 kit 与 `CONTESTS_AND_AWARDS.md` 一致要求「经 Vibe Lab 提交参赛的作品须在规定位置带前缀 **`【PICO Space Program 参赛作品】`**」，GazeDrop kit 的中国区展示标题为 `【PICO Space Program 参赛作品】GazeDrop XR · ...`，NetSight/HoloVoice kit 头部写明「CN Vibe Lab Prefix / 中国区参赛标题前缀」。[本地] `/Users/ln/Developer/Personal/gazedrop-xr/docs/CONTEST_SUBMISSION_KIT.md` 第 3 行；`/Users/ln/Developer/Personal/netsight-mr/docs/CONTEST_SUBMISSION_KIT.md` 第 3 行；`/Users/ln/Developer/Personal/holovoice-xr/docs/CONTEST_SUBMISSION_KIT.md` 第 3 行；`/Users/ln/Developer/Personal/pico-space-pro-kit/docs/CONTESTS_AND_AWARDS.md` 第 15、51 行；`creator-platforms.md` 第 95、353 行。**但本次下载的赛规 PDF 8 页全文与赛事首页 HTML 均未检出该前缀字符串** → 按「待复核 #1」处理：Starter 默认在 `app.description` 首行注入该前缀（与团队既定口径一致），提交前由本人在赛事报名/提交表单或当期 FAQ 核对位置（简介首行 vs 名称前缀；团队 SOP 明确「名称本身不加赛事前缀，前缀放简介首行」）。

---

## 9. Starter 校验器与本规则的映射

机器可读规则见同仓 `tools/vibelab_rules.json`（与本文同基准日），建议校验器实现以下检查层级：

1. **YAML schema 校验**（zod/JSON Schema 等价）：必填字段、类型、长度、正则（repo_url/commit_sha/email）、枚举（category/tech_stack/ai_tool 预设/features/tags 预设键/visibility）、`none` 互斥、数组数量（detail_images 1–7、videos ≤3、teammates ≤3、tags 按 profile）。
2. **枚举勘误**：`tags` 中 `vibelab_server_vibe_app_tag_utilities`→`..._utility`；`..._accessibility` 非预设；`category: Games`→`game`；`features` 去 `microphone`/长句；`tech_stack: webxr_android_hybrid` 按自定义长度口径告警。
3. **资产存在性 + 规格**：引用文件存在；扩展名；字节上限（图标 4 MiB、图/封面/海报 5 MiB、视频 500 MiB）；图片用图像库校验**精确像素**（1024² / 2560×1440）与格式嗅探；视频 MP4 ftyp；建议 sRGB/EXIF 检查。
4. **仓库/工程静态检查**（在导出的单应用仓根运行）：`settings.gradle*` 存在且仅一个 `com.android.application` module；`gradle/wrapper/gradle-wrapper.properties` distributionVersion=8.13；根/版本目录 AGP 8.13.x；`compileSdk/targetSdk ∈ {35,36}`、`minSdk ≤35`；Java/Kotlin target ≤17；仓库声明含 Volcengine 且无 `mavenLocal()`/私有凭据；无 `local.properties`、`*.keystore`/`*.jks`、签名密码、`.env`；`gradlew`/`gradlew.bat`/wrapper jar 存在；`abiFilters` 仅 arm64-v8a；`.so` LOAD 对齐 ≥0x4000（`llvm-readelf -l`）+ `zipalign -c -P 16`；单文件 ≤100 MB。
5. **文案/合规检查**：Markdown 白名单语法（拒绝表格、图片、HTML、二级以上标题等）；赛事前缀存在性（按 profile 开关）；AI 字段非占位符且与 `journal.jsonl`/提交记录可对应（人工核验项）。
6. **提交前人工项**：干净克隆 `./gradlew assembleRelease` 通过；同版 30 分钟 soak；本人登录表单锁定 SHA；双回执存档。

### 9.1 本仓校验器的实际运行方式

上述检查层级由同仓 `tools/vibelab_check.py`（纯标准库，规则数据 `tools/vibelab_rules.json`，自测 `tools/test_vibelab_check.py`，共 39 个 unittest）实现：

```sh
python3 -I tools/vibelab_check.py [gradle-root] [--apk <apk>] [--json]
```

- 不带 `--apk` 时执行第 1–3、5 层与仓库静态检查；若磁盘上存在 APK，会自动探测 `vibelab.yaml` 的 `build.apk_path`，回退 `app/build/outputs/apk/release/app-release-unsigned.apk`、`app-release.apk`、`debug/app-debug.apk`，并追加第 4 层的 APK 三项（体积 <100 MiB、`zipalign -c -P 16`、每个 `.so` 的 PT_LOAD `p_align ≥ 0x4000` 与 ABI 仅 `arm64-v8a`）。显式 `--apk` 优先；CI（`.github/workflows/ci.yml`）在 `assembleRelease` 后显式传 `--apk` 并运行 unittest。
- 退出码：`0` 无 FAIL（允许 WARN）；`1` 有 FAIL；`2` 路径/参数错误。WARN（模板占位符、参赛前缀未证实、zipalign 缺失等）需人工逐条确认。
- 审计 monorepo 时 `gradle-root` 传含 `settings.gradle(.kts)` 的目录（如 `android/`）；复制校验器到其他仓时须连同 `vibelab_rules.json` 放在同一 `tools/` 目录（也可用环境变量 `VIBELAB_RULES_JSON` 指定规则文件）。

---

## 10. 未验证 / 版本敏感规则清单（提交前必须复核）

| # | 规则点 | 现状证据 | 复核方式 |
| --- | --- | --- | --- |
| 1 | 参赛作品须在 Vibe Lab **简介首行**加 `【PICO Space Program 参赛作品】` | 四份参赛 kit + 两份本地调研文档一致使用；本次抓取的赛规 PDF（8 页 pypdf 全文）与赛事首页静态 HTML 未检出该字符串 | 本人登录 [赛事官网](https://spaceprogram-cn.picoxr.com/) 报名/提交表单与 FAQ（可能客户端渲染）、Vibe Lab 提交表单当期提示核对；必要时问官方社群 |
| 2 | 赛事报名手机号须与 PICO 开发者账号手机号匹配 | 仅 `creator-platforms.md` 转述（第 95 行） | 报名页实际账号体系核对 |
| 3 | 中国区赛参赛者须年满 18 周岁 | 调研称赛规 + 客户端年龄拦截；PDF 提取文本无明文；全球 Devpost 明确 18+ | 赛规 PDF 原版排版（图片/字体编码可能漏提取）或报名表单年龄字段核对 |
| 4 | Vibe Lab 云端是否对 Android Spatial 包**硬卡 16 KB 页对齐**（`Validate-VibeLabApk.py` 是否平台云端脚本） | 官方要求页正文未列硬门槛；内嵌 Unity Prompt 默认 `warn`（现役设备 4KB 页）；团队 kit 称平台审核脚本核验；Space Pro 为 Android 16 | 首次真实提交看云打包/审核日志；开工单或社群确认；Starter 按 enforce 自检 |
| 5 | 网页表单标签与 CLI yaml 标签的口径差异：表单 ≤10 个（字典+自定义），CLI 0.1.16 恰好 1 个预设键；未知 `vibelab_server_*` 键（`utilities`/`accessibility`）后端是否接受 | 官方两入口文档 + CLI zod 实测 | 以实际提交入口校验为准；CLI 路线严格用 11 键；网页路线可多标签 |
| 6 | 自定义字符串长度：网页表单称其他技术栈/AI IDE 手动输入 ≤10 字符、队友每个 ≤10 字符；CLI schema 允许 custom ai_tool/tech_stack ≤20、teammate ≤20 | 官方发布指南字段表 vs CLI 0.1.16 zod 常量 | 提交时观察表单 maxlength/CLI 校验；Checker 默认按更严 10 |
| 7 | Vibe Lab 实际审核时长、云打包成功率与常见日志 | 官方营销「24 小时」；团队无真实提交回执 | GazeDrop 首次提交记录真实时间与日志，回写本规则 |
| 8 | 纯 WebXR/`webxr_android_hybrid` 作品能否参评中国区 Space Program 三条赛道（对应四种作品类型） | 官方规则 PDF（2026-12-04 核对）按 SDK 形态定义四种作品类型、归为三条赛道；Neon Coaster 为 Three.js+薄壳 | 官方社群/赛事咨询确认；先以 Vibe Lab hybrid 上架 |
| 9 | Vibe Lab 是否有 APK 体积上限（除 GitHub 单文件 100MB）、视频时长/编码/帧率强制项 | 官方 Vibe Lab 文档仅写素材与单文件限制；CLI 仅校验 MP4 魔数与 500MB | 首次提交/工单确认 |
| 10 | `pico-release-cli-row`（海外区）当前是否可用、英文发布指南与中文通道差异 | pico-cli 1.0.0 注册表含 row 包；前期调研称美国区暂不可用 | `pico-cli tool list --format json` 实测 |
| 11 | Vibe Lab 个人免费作品是否强制简体中文隐私政策/UGC 内容检测能力 | 内容准则主要面向中国大陆应用/商店；Vibe Lab 表单字段表无隐私政策项，但区域固定大陆 | 提交表单实际字段 + 平台审核反馈 |
| 12 | 标签字典 `strategy` 中文标签在 CLI 为「策略解谜」、网页表单为「策略」；字典可能随版本增减 | CLI 0.1.16 bundle 与 2026-12-04 网页文档 | 提交前以表单当期字典与最新 CLI `init` 交互选项为准（`npm view @picoxr/pico-release-cli-cn version`） |
| 13 | Space Program 奖项金额表在 PDF 中以表格/图片呈现，文本提取不完整；¥462,400+ 与各档金额来自官网卡片 + 本地调研交叉 | 官网静态 HTML 卡片逐字可见各档金额 | 以赛规 PDF 原版与官方通知为准 |

---

## 11. 证据索引（2026-12-04 取证）

### 官方在线来源（当日 curl 抓取 HTTP 200 并解析 Next.js 内嵌 docData / PDF 全文 / npm 包）

1. PICO Vibe Lab 平台作品发布指南（中国大陆用户）：https://developer-cn.picoxr.com/document/distribute/upload-to-vibelab/ —— 字段/物料/状态机/提交条件表逐字提取。
2. Android Spatial 与 Unity 应用的提交要求（云打包要求）：https://developer-cn.picoxr.com/document/distribute/pico-vibelab-requirements/ —— 工具链/仓库/依赖/签名/包名/Unity 全量条款 + 内嵌 Agent Prompt v1.5。
3. 注册开发者帐号：https://developer-cn.picoxr.com/document/distribute/create-a-developer-account/
4. 中国大陆应用内容准则：https://developer-cn.picoxr.com/document/distribute/content-review-for-mainland-china/
5. PICO 开发者分发页（中国）：https://developer-cn.picoxr.com/distribute/ —— 「无需组织认证……24 小时」「Discord/Mentor/Showcase」i18n 字符串逐字。
6. 官方博客《从安装、开发、调试到分发至 Vibe Lab，全程用自然语言》（PICO CLI 0.7.0，2026-11-19/20）：https://developer-cn.picoxr.com/blog/vibelab-ai-workflow/
7. PICO Space Program 中国区官网（含 FAQ：4 人队、截止前可多次更新）：https://spaceprogram-cn.picoxr.com/
8. PICO Space Program 规则说明 PDF（8 页，已下载并全文提取）：https://spaceprogram-cn.picoxr.com/docs/pico-space-program-rules.pdf
9. 官方 CLI 包 `@picoxr/pico-release-cli-cn@0.1.16`（npm registry tarball，README + `dist/src/cli/main.js` zod  schema/枚举/资产校验）：https://registry.npmjs.org/@picoxr/pico-release-cli-cn/-/pico-release-cli-cn-0.1.16.tgz
10. 官方 CLI 总入口 `@picoxr/pico-cli@1.0.0`（工具注册表 pin release CLI 0.1.16、cn/row 分区）：https://registry.npmmirror.com/@picoxr/pico-cli/-/pico-cli-1.0.0.tgz
11. 创作者后台：https://developer-cn.picoxr.com/vibelab/myapp （需登录，未抓取表单内部）
12. 英文同名指南（通道口径对照）：https://developer.picoxr.com/document/distribute/upload-to-vibelab/

### 本机证据（绝对路径）

- `/Users/ln/Developer/Personal/pico-space-pro-kit-claude/docs/research/claude-sweep/creator-platforms.md` —— §1.1 Vibe Lab 事实卡（26–95 行）、§2.2 踩坑清单（231–260 行）、§4.1 发布 Checklist（333–361 行）、§5 待验证（419–430 行）、§6 来源（434–458 行）。
- `/Users/ln/Developer/Personal/pico-space-pro-kit-claude/docs/research/claude-sweep/pico-dev-account.md` —— 账号双区/实名/免费（13–16 行）、Vibe Lab 通道（138 行）、账号表（约 30–40 行）、来源表（189 行）。
- `/Users/ln/Developer/Personal/pico-space-pro-kit-claude/docs/research/claude-sweep/pico-contests.md` —— Space Program 时间线/资格/前缀转述（71、87、97 行等）。
- `/Users/ln/Developer/Personal/pico-space-pro-kit/docs/DISTRIBUTION_AND_STORE.md` —— APK 门槛/16KB/R1001/CLI 流程（69–123 行）。
- `/Users/ln/Developer/Personal/pico-space-pro-kit/docs/CONTESTS_AND_AWARDS.md` —— 前缀与素材清单（15、51、143 行）。
- `/Users/ln/Developer/Personal/gazedrop-xr/android/vibelab.yaml` —— 最全团队清单模板（app/version/build/spatial 全字段）。
- `/Users/ln/Developer/Personal/netsight-mr/android/vibelab.yaml` —— 清单模板基准（字段最全、三容器）。
- `/Users/ln/Developer/Personal/holovoice-xr/android/vibelab.yaml` —— 长 description/notes 与扩展 features 实例（含非枚举 `microphone`）。
- `/Users/ln/Developer/Personal/neon-coaster-xr/android/vibelab.yaml` —— `webxr_android_hybrid` + 自由标签反例。
- `/Users/ln/Developer/Personal/gazedrop-xr/docs/CONTEST_SUBMISSION_KIT.md`、`/Users/ln/Developer/Personal/netsight-mr/docs/CONTEST_SUBMISSION_KIT.md`、`/Users/ln/Developer/Personal/holovoice-xr/docs/CONTEST_SUBMISSION_KIT.md` —— 参赛标题前缀、演示脚本、物料核验清单。
- `/Users/ln/Developer/Personal/gazedrop-xr/android/gradle/wrapper/gradle-wrapper.properties`、`.../gradle/libs.versions.toml`、`.../app/build.gradle.kts`、`.../settings.gradle.kts` —— 工具链与仓库配置实证。

> 抓取解析方法备注：官方文档站为 Next.js（RSC flight + Quill/Arco 文档 JSON），普通正文抽取不全；本次用 `curl` 取 HTML 后解码 `self.__next_f.push` flight、定位 `docData` JSON 并遍历 Quill Delta `ops[].insert` 与表格单元格得到逐字文本；PDF 用 pypdf 提取 8 页；npm 包解包后只读检索（未执行包内代码）。
