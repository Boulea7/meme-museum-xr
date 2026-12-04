# 素材与许可 / Asset Credits — 《抽象名画馆 · 黄团修复师》/ Meme Museum: Blob Restorer

- 生成日期 / Generated: **2026-12-04**
- 机器可读清单 / Machine-readable manifest: [`web/art/CREDITS.json`](web/art/CREDITS.json)（46 条记录：44 个原有素材文件 + 自托管宋体子集 woff2 与 OFL 文本，每条含 `path / title / author / source_url / license / modifications / size_bytes`）
- 处理脚本与原始元数据 / Reproducible pipeline: [`tools/`](tools/)（`fetch_paintings.py`、`process_paintings.py`、`fetch_env_polyhaven.py`、`pack_glb.py`、`prepare_web_assets.py`、`build_credits.py`；元数据 `tools/paintings_metadata.json`、`tools/env_polyhaven_metadata.json`、`tools/delivery_manifest.json`）
- 本地 CC0 素材库 / Local CC0 library: `~/Developer/Personal/pico-asset-library`（各来源目录的 `LICENSE_NOTES.md` 与 `manifest.json` 记录了完整采集与校验过程；`tools/prepare_web_assets.py` 可用环境变量 `PICO_ASSET_LIBRARY` 指向其他检出位置）

## 1. 许可总览 / License overview

| 类别 / Category | 许可 / License | 说明 / Notes |
|---|---|---|
| 游戏代码 / Game code | **MIT**（本任务范围外，由代码步骤维护） | 代码与素材许可分离 / Code is licensed separately under MIT. |
| 6 幅名画 / 6 paintings | **Public Domain / PD-Art**（Wikimedia Commons 逐文件页核验） | 作者去世均超过 100 年；每个文件页的 wikitext 许可模板与 PD 分类已记录在 `tools/paintings_metadata.json`。/ All artists died >100 years ago; PD tags verified on each Commons file page. |
| 环境贴图、HDRI、3D 模型 / Env textures, HDRI, models | **CC0 1.0 Universal**（Poly Haven、Kenney） | CC0 不要求署名；本项目仍自愿完整致谢。/ No attribution required; credited voluntarily. |
| 音频 / Audio | **CC0 1.0**（OpenGameArt CC0 条目、Freesound CC0 条目、Kenney CC0 音频包） | 仅选用构建报告中明确标记 CC0 的文件；OpenGameArt `completion-sound` 页面同时提供 CC0/OGA-BY 3.0，本项目按 CC0 使用。/ Only explicitly CC0-harvested files were used. |
| 黄团角色 / Blob mascot 黄团 | 本项目原创 / Original to this project | 黄色圆身、圆点眼、挤压拉伸动画均为代码/原创设计；未使用任何现有卡通角色名称或素材。/ The mascot is original; no third-party character assets or names are used. |

CC0 法律文本 / CC0 legal code: <https://creativecommons.org/publicdomain/zero/1.0/legalcode>
Poly Haven 许可说明 / Poly Haven license: <https://polyhaven.com/license>
Kenney 许可 / Kenney license: <https://kenney.nl/pages/license>

## 2. 六幅公有领域名画 / Six public-domain masterpieces

输出目录 / Output: `web/art/paintings/`。每幅产出 `<slug>.jpg`（长边 ≤2048，JPEG q85，sRGB）与 `<slug>-thumb.jpg`（长边 512，q82，sRGB）。所有输出仅做缩放/重编码/色彩管理，**未改动画面内容**；meme 恶作剧层由游戏以独立透明叠加层实现。/ Outputs are resized/re-encoded/color-managed only; meme edits are separate runtime overlay layers.

| Slug / 文件 | 作品 / Work（中 / EN） | 作者 / Artist | 年代 / Year | Commons 文件页 / File page | 许可标签 / License tag |
|---|---|---|---|---|---|
| `mona-lisa` | 蒙娜丽莎 / Mona Lisa | Leonardo da Vinci（C2RMF / 卢浮宫修版扫描 / C2RMF retouched scan） | c. 1503–1519 | [File:Mona Lisa, by Leonardo da Vinci, from C2RMF retouched.jpg](https://commons.wikimedia.org/wiki/File:Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg) | Public domain；wikitext `{{PD-Art}}`；分类 `PD-Art (PD-old-100-expired)`、`CC-PD-Mark` |
| `starry-night` | 星月夜 / The Starry Night | Vincent van Gogh（MoMA 藏；标准色彩平衡 PD 扫描 / color-balanced PD scan） | 1889 | [File:VanGogh-starry night ballance1.jpg](https://commons.wikimedia.org/wiki/File:VanGogh-starry_night_ballance1.jpg) | Public domain；`{{PD-Art}}`；`PD-Art (PD-old-100-expired)`、`CC-PD-Mark` |
| `the-scream` | 呐喊 / The Scream | Edvard Munch（Google Art Project 扫描，挪威国家博物馆 / Nasjonalmuseet） | 1893 | [File:Edvard Munch - The Scream - Google Art Project.jpg](https://commons.wikimedia.org/wiki/File:Edvard_Munch_-_The_Scream_-_Google_Art_Project.jpg) | Public domain；`{{PD-Art}}`（API `LicenseShortName=Public domain`） |
| `girl-pearl-earring` | 戴珍珠耳环的少女 / Girl with a Pearl Earring | Johannes Vermeer（海牙莫瑞泰斯皇家美术馆 / Mauritshuis） | c. 1665 | [File:Meisje met de parel.jpg](https://commons.wikimedia.org/wiki/File:Meisje_met_de_parel.jpg) | Public domain；`{{PD-Art}}` |
| `great-wave` | 神奈川冲浪里 / The Great Wave off Kanagawa | Katsushika Hokusai（葛饰北斋） | 1831 | [File:The Great Wave off Kanagawa.jpg](https://commons.wikimedia.org/wiki/File:The_Great_Wave_off_Kanagawa.jpg) | Public domain；`{{PD-Art}}`；`PD-Art (PD-old-100-expired)`、`CC-PD-Mark` |
| `birth-of-venus` | 维纳斯的诞生 / The Birth of Venus | Sandro Botticelli（佛罗伦萨乌菲齐美术馆 / Uffizi） | c. 1485 | [File:The Birth of Venus (Botticelli) 1.jpg](https://commons.wikimedia.org/wiki/File:The_Birth_of_Venus_(Botticelli)_1.jpg) | Public domain；`{{PD-Art}}` / `PD-old-100-expired` |

选品备注 / Selection notes:
- 《星月夜》最初候选的 Commons 大文件 `Van Gogh - Starry Night - Google Art Project.jpg`（44567×35291、696 MB）实际是《罗纳河上的星夜》且超出缩略图服务 512 MiB 源上限；已改用真正的《星月夜》标准 PD 扫描 `VanGogh-starry night ballance1.jpg`（1879×1500，PD-Art 分类核验）。/ A mislabeled GAP candidate (actually *Starry Night Over the Rhône*) and an oversized source were rejected; the correct MoMA *Starry Night* PD scan was used.
- 下载使用通用 UA `MemeMuseumAssetFetcher/0.1 (open-source game; asset sourcing)` 与 Commons API（`prop=imageinfo|categories`、`iiprop=url|extmetadata`、`iiurlwidth=2048`）；原始字节保存在 `/tmp/claude-takeover/paintings.*/`（不可信下载目录），处理脚本位于项目 `tools/`。

## 3. 画廊环境 PBR 贴图 / Gallery PBR textures

输出目录 / Output: `web/art/env/`。每套含 `_color.jpg`（1024²，q84，sRGB）、`_normal.jpg`（OpenGL 风格法线，1024²，q88，数据图不做色彩转换）、`_rough.jpg`（粗糙度，1024²，q88）。源为 2K JPG，仅缩放/重编码。/ Each set ships color (sRGB) + OpenGL normal + roughness at 1024 px; only resize/re-encode.

| 输出前缀 / Output prefix | 材质 / Material | 作者 / Author | 来源 / Source | 许可 |
|---|---|---|---|---|
| `floor-marble-cream_*` | 奶油色大理石地砖 / Cream marble tile floor（Marble 01） | Rob Tuytel | <https://polyhaven.com/a/marble_01>（本地库 `polyhaven/textures/marble_01/`） | CC0-1.0 |
| `floor-terrazzo-warm_*` | 暖色水磨石地砖 / Warm terrazzo tile floor（Terrazzo Tiles，对齐 GDD §9.2 水磨石方向） | Amal Kumar | <https://polyhaven.com/a/terrazzo_tiles>（本地库 `polyhaven/textures/terrazzo_tiles/`） | CC0-1.0 |
| `floor-oak-light_*` | 浅色橡木地板 / Light oak plank floor（Laminate Floor 02，任务要求的浅木选项） | Dario Barresi; Charlotte Baglioni | <https://polyhaven.com/a/laminate_floor_02>（Poly Haven API 直取，元数据 `tools/env_polyhaven_metadata.json`） | CC0-1.0 |
| `wall-stucco-warm-white_*` | 暖白细灰泥墙面 / Warm white fine stucco wall（White Stucco，接近 GDD 墙色 `#F6F1E7`，运行时可用材质色微调） | Amal Kumar | <https://polyhaven.com/a/white_stucco>（Poly Haven API 直取） | CC0-1.0 |

## 4. 室内 HDRI / Indoor HDRIs（IBL）

输出目录 / Output: `web/art/env/`，Radiance RGBE `.hdr`，1024×512（1K，适配移动 XR；GDD §16.2 建议 1K–2K PMREM）。

| 文件 / File | 场景 / Scene | 作者 / Author | 来源 / Source | 许可 |
|---|---|---|---|---|
| `hdri-sculpture-exhibition-1k.hdr`（1.58 MB，MD5 `83f856768e2d794dac600584a67b8e2f`） | 雕塑展厅 / Sculpture exhibition（主题首选 IBL，暖白画廊光） | Oliksiy Yakovlyev | <https://polyhaven.com/a/sculpture_exhibition>（本地库 `polyhaven/hdri/sculpture_exhibition/`，与 API 1K 字节/MD5 一致） | CC0-1.0 |
| `hdri-white-studio-06-1k.hdr`（1.33 MB） | 白色摄影棚柔和天光 / White studio soft skylight（备选中性柔光 IBL） | Grzegorz Wronkowski | <https://polyhaven.com/a/white_studio_06>（Poly Haven API 直取） | CC0-1.0 |

## 5. 3D 道具模型 / 3D props（自包含 GLB）

输出目录 / Output: `web/art/models/`。Poly Haven 的 glTF 包（`.gltf` + `.bin` + 1K JPG 贴图）与 Kenney 的外部贴图 GLB 均由 `tools/pack_glb.py`（Python 标准库）打包为单个自包含 GLB；几何与贴图像素未改动。四个 GLB 均通过 three.js r174 `GLTFLoader`（Node）实际解析，三角面数与源一致。/ All GLBs were re-packed into self-contained binaries and smoke-tested with three.js r174 GLTFLoader.

| 文件 / File | 道具 / Prop | 三角面 / Tris | 作者 / Author | 来源 / Source | 许可 |
|---|---|---:|---|---|---|
| `bench-painted-wooden.glb`（1.94 MB） | 彩绘木质博物馆长椅 / Painted wooden museum bench（PBR 1K 三图） | 630 | Kirill Sannikov | <https://polyhaven.com/a/painted_wooden_bench>（本地库 `polyhaven/models/painted_wooden_bench/`） | CC0-1.0 |
| `bust-marble.glb`（0.88 MB） | 大理石半身像 / Marble bust（画廊核心氛围展品） | 17,456 | Rico Cilliers | <https://polyhaven.com/a/marble_bust_01> | CC0-1.0 |
| `plant-potted-02.glb`（2.57 MB） | 盆栽植物 / Potted plant 02（陶盆+叶片 PBR 双材质 6 图） | 69,806 | Rico Cilliers | <https://polyhaven.com/a/potted_plant_02> | CC0-1.0 |
| `plant-planter-kenney.glb`（31 KB） | 低多边形盆栽灌木 / Low-poly planter with shrub（Kenney 郊区城市包，轻量备选） | 204 | Kenney (Kenney Vleugels) | <https://kenney.nl/assets/city-kit-suburban>（本地库 `kenney/city-kit-suburban/`，包内 `License.txt` 为 CC0） | CC0-1.0 |

绳栏/隔离柱 / Rope barriers: 本地 Poly Haven 522 个模型目录与 Kenney 全部包中均无博物馆绳栏/伸缩柱模型（库采集说明 §5.1 已全文检索确认）；该道具将由游戏代码用圆柱立柱 + 曲线绳管程序化生成，不涉及素材许可。/ No CC0 rope-stanchion model exists in the local catalogs; rope barriers are generated procedurally in code.

## 6. 音频 / Audio（Ogg Vorbis）

输出目录 / Output: `web/audio/`，共 14 个文件、约 0.85 MB（GDD §12.3 音频资产预算 < 8 MB）。原始 OGG 直接复制并改为项目 slug；WAV/MP3 用 ffmpeg 原生 Vorbis 编码器（quality 4）转码，内容未编辑。/ 14 Ogg files, ~0.85 MB; originals copied or transcoded without content edits.

| 文件 / File | 游戏事件 / In-game event | 作者 / Author | 来源 / Source | 许可 |
|---|---|---|---|---|
| `ambience-gallery-loop.ogg`（252 KB，8.2 s 循环） | 画廊环境底噪床 / Gallery ambience bed（与 Web Audio 合成的空调棕噪/脚步层混合，GDD §12.2） | rubberduck | [OpenGameArt — 30 CC0 SFX Loops (`ambient_01`)](https://opengameart.org/content/30-cc0-sfx-loops) | CC0-1.0 |
| `hint-wind-chime.ogg`（55 KB） | 闲置提示 / Inactivity hint（`hint_chime`） | Soup_UnderScore | [Freesound #708025 Wooden Wind Chime in Breeze](https://freesound.org/people/Soup_UnderScore/sounds/708025/) | CC0-1.0 |
| `restore-chime-tree.ogg`（188 KB） | 画作修复成功 / Painting restored（风铃树） | johnnyguitar01 | [Freesound #418164 Gentle chime tree](https://freesound.org/people/johnnyguitar01/sounds/418164/) | CC0-1.0 |
| `certificate-little-bell.ogg`（132 KB） | 获得修复证书 / Certificate awarded | NikoletB | [Freesound #846674 Little bell](https://freesound.org/people/NikoletB/sounds/846674/) | CC0-1.0 |
| `restore-kalimba-two-notes.ogg`（15 KB） | 修复确认双音 / Restore confirmation（卡林巴双音） | railkill | [OpenGameArt — Kalimba Two Notes](https://opengameart.org/content/kalimba-two-notes) | CC0-1.0 |
| `restore-completion-stinger.ogg`（15 KB） | 完成短句 / Completion stinger | haeldb | [OpenGameArt — Completion Sound](https://opengameart.org/content/completion-sound) | CC0-1.0（页面双许可 OGA-BY 3.0/CC0，按 CC0 使用） |
| `ui-tick.ogg`（5 KB） | UI 点击 / UI tick | Kenney | <https://kenney.nl/assets/ui-audio>（`click1.ogg`） | CC0-1.0 |
| `ui-confirm.ogg`（9 KB） | UI 确认 / UI confirm | Kenney | <https://kenney.nl/assets/interface-sounds>（`confirmation_001.ogg`） | CC0-1.0 |
| `blob-pluck.ogg`（6 KB） | 黄团捏取/收集拨弦 / Blob pinch-collect pluck | Kenney | <https://kenney.nl/assets/interface-sounds>（`pluck_001.ogg`） | CC0-1.0 |
| `blob-pop.ogg`（6 KB） | 黄团弹跳/柔和啵音 / Blob soft boing-pop | Kenney | <https://kenney.nl/assets/interface-sounds>（`drop_002.ogg`） | CC0-1.0 |
| `ding-step-1.ogg` … `ding-step-4.ogg`（21–52 KB） | 顺序点亮谜题第 1–4 步 / Order-lighting steps 1–4 | pwl | [OpenGameArt — Bell Ding Schimes](https://opengameart.org/content/bell-dingschimes)（`bell_ding1..4.wav`） | CC0-1.0 |

**黄团笑声 / Blob giggle:** 本地 CC0 音频库（Freesound/OpenGameArt/Kenney 共数百条）中没有可爱笑声/giggle 素材；按任务预案与 GDD §8.5，黄团的嗓音（giggle、问候啾鸣）由 `web/audio/sound.mjs` 用 Web Audio API 运行时合成（正弦/三角波 + 音高包络 + 颤音 + 低通），**零音频资产、零语言依赖**。`blob-pluck.ogg` / `blob-pop.ogg` 仅作为捏取/弹跳的 CC0 采样补充。/ No CC0 giggle recording exists in the library; the blob voice is synthesized at runtime with Web Audio per GDD §8.5.

## 7. 体量与预算 / Size budget

| 目录 / Directory | 文件数 / Files | 逻辑大小 / Bytes |
|---|---:|---:|
| `web/art/paintings/`（12 JPG） | 12 | 7.71 MB |
| `web/art/env/`（12 JPG + 2 HDR） | 14 | 3.13 MB 贴图 + 2.91 MB HDR = 6.04 MB |
| `web/art/models/`（4 GLB） | 4 | 5.55 MB |
| `web/audio/`（14 OGG） | 14 | 0.85 MB |
| `web/art/fonts/`（Noto Serif SC 子集 woff2 + OFL 文本） | 2 | 0.25 MB |
| `web/art/CREDITS.json` | 1 | ~0.03 MB |
| **`web/` 合计 / Total** | **47** | **~20.4 MB（19.5 MiB）** |

满足任务“web 资产总量约 25 MB 以内”的约束，并为后续 KTX2/ASTC 压缩纹理、字体子集与代码预留空间（GDD §16 首包预算 < 60 MB）。/ Within the ~25 MB web-asset target; headroom remains for KTX2/ASTC textures and font subsets.

## 8. 处理与安全记录 / Processing & safety

- 画作原始下载位于 `mktemp -d /tmp/claude-takeover/paintings.XXXXXX` 新建的不可信目录；Poly Haven 原始下载位于 `/tmp/claude-takeover/env.XXXXXX`。所有处理脚本写在项目 `tools/`，用 `python3 -I`（隔离模式，仅标准库）或 macOS 自带 `sips` / `ffmpeg` 执行；未运行任何下载归档中的脚本或工程文件。/ Downloads stayed in fresh mktemp dirs under `/tmp/claude-takeover`; scripts live in the project and ran with `python3 -I`, `sips`, or `ffmpeg`; no archive contents were executed.
- 所有输出通过尺寸/色彩配置校验（画作与彩色贴图均为 sRGB、长边达标）；4 个 GLB 通过 three.js r174 解析；14 个 OGG 与 2 个 HDR 通过 ffprobe/文件头校验；`CREDITS.json` 44 条记录的必填字段与路径存在性经脚本断言。/ Outputs were verified for dimensions, sRGB tagging, GLB parseability (three.js r174), audio/HDR headers, and credits completeness.
- 许可核验证据：Commons `extmetadata.LicenseShortName` + 文件页 wikitext PD 模板 + PD 分类（`tools/paintings_metadata.json`）；Poly Haven/Kenney/OpenGameArt/Freesound 的许可与作者来自本地库 `manifest.json`、`LICENSE_NOTES.md` 及音频采集报告 `audio/_work/fs_build_report.json`、`oga_build_report.json`。/ License evidence is preserved in the tools metadata JSONs and the library manifests/reports.

## 9. 自托管中文衬线字体 / Self-hosted Chinese serif font (Noto Serif SC subset)

游戏标题、画站名与弹窗标题使用 `"Noto Serif SC", "Songti SC", Georgia, serif` 衬线栈（`web/style.css`）。此前中文衬线完全依赖系统回退（macOS Songti SC / 其他平台 Noto Serif 回退）；本里程碑起自托管 OFL 子集 woff2，保证所有平台标题字形一致且离线可用（不申请网络权限、运行时零外部字体请求）。/ Title, painting-name and modal headings use the serif stack; the Chinese serif was previously system-fallback only. A self-hosted OFL subset woff2 now ships so heading glyphs are identical offline on every platform, with zero runtime font requests.

| 项 / Item | 内容 / Value |
|---|---|
| 字体 / Font | **Noto Serif SC**（思源宋体）可变字体子集，字重轴 wght 200–900 保留 / Variable-font subset, weight axis retained |
| 上游来源 / Upstream | Google Fonts 官方仓库 `google/fonts` 的 `ofl/notoserifsc/NotoSerifSC[wght].ttf`：<https://github.com/google/fonts/tree/main/ofl/notoserifsc>（与 `tools/fonts/NotoSansSC-VF.ttf` 同一镜像来源约定） |
| 源文件校验 / Source SHA-256 | `050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9`（25,125,512 字节，下载于 2026-12-04 至 `/tmp/claude-takeover/font-serif-20261204/` 新建空目录） |
| 许可 / License | **SIL Open Font License 1.1**；许可证原文随附 [`web/art/fonts/NotoSerifSC-OFL.txt`](web/art/fonts/NotoSerifSC-OFL.txt)（上游 `ofl/notoserifsc/OFL.txt` 未修改副本，4,350 字节，SHA-256 `5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6`）。OFL 允许免费商用、嵌入与再分发；子集为修改衍生物，仍以 OFL 发布，不单独售卖字体、不使用保留字体名。 |
| 产物 / Output | [`web/art/fonts/NotoSerifSC-subset.woff2`](web/art/fonts/NotoSerifSC-subset.woff2)：**253,328 字节（247.4 KiB）**，≤ 600 KB 目标；woff2/Brotli；1,049 个字形；保留 `fvar` wght 轴与 GSUB/GPOS 布局特性；去除 hinting。产物 SHA-256 `397b2f919793bce5e0769216b9f8709e86f09120ef05efdf217deefebf1cfdcf`。 |
| 子集字符集 / Charset | 扫描 `web/*.mjs`、`web/puzzles/*.mjs`、`web/*.html`、`web/*.css` 全部实际文本（中英双语字符串表、DOM 模板、CSS 内容、注释外的可见文案）+ ASCII 可打印字符，共 **624 个唯一字符**（497 个汉字 + 中文标点/全角符号 + `★☆✓·—…～°×→≈≤§` 等符号 + 95 个 ASCII）。校验断言 `蒙/娜/丽/黄/团/修/复/引/导` 等关键汉字均在 cmap。 |
| 子集化方法 / Subsetting | fontTools `pyftsubset` 同一引擎（`fontTools.subset.main`），参数 `--flavor=woff2 --layout-features=* --no-hinting --desubroutinize --name-IDs=* --name-legacy --name-languages=* --text=<扫描字符集>`；Brotli 压缩。可复现脚本：[`tools/subset_noto_serif.py`](tools/subset_noto_serif.py)（扫描字符集、子集化、体积 ≤600KB 与轴/关键字形校验一体）。 |
| 复现命令 / Reproduce | `python3 -m venv /tmp/claude-takeover/venv-fonts && /tmp/claude-takeover/venv-fonts/bin/pip install fonttools brotli`，然后 `/tmp/claude-takeover/venv-fonts/bin/python -I tools/subset_noto_serif.py --source <下载的 NotoSerifSC[wght].ttf>`（脚本默认输出到 `web/art/fonts/NotoSerifSC-subset.woff2`）。 |
| 运行时引用 / Runtime | `web/style.css` 顶部 `@font-face { font-family: "Noto Serif SC"; src: url("./art/fonts/NotoSerifSC-subset.woff2") format("woff2"); font-weight: 200 900; font-display: swap; }`；既有声明 `font-family: "Noto Serif SC", "Songti SC", Georgia, "Times New Roman", serif` 不变，字体未覆盖的字形自动回退系统宋体/衬线。Android WebView 经 WebViewAssetLoader 离线加载 `web/`，字体随包可用。 |

说明 / Notes: 子集只保留本项目当前文案用到的字符；后续新增中文文案后重跑 `tools/subset_noto_serif.py` 即可把新字符纳入（脚本每次从源码重新扫描）。`tools/fonts/NotoSansSC-VF.ttf`（Noto Sans SC 全量可变字体，17.8 MB）仍仅用于 `tools/make_poster.py` 商店物料渲染，不进入 `web/` 运行时包；本次新增的 Serif 源字体按下载安全规则保留在 `/tmp/claude-takeover/` 临时目录，未提交仓库，仓库只提交 247 KiB 子集与 OFL 文本。
