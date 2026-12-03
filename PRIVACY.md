# 隐私政策 / Privacy Policy

**《抽象名画馆 · 黄团修复师》（Meme Museum: Blob Restorer）**
更新日期 / Updated: 2026-12-04

本文件同时作为应用内「素材与许可 → 隐私政策」弹窗的文本来源，以及 Vibe Lab / PICO Space Program 提交表单要求的隐私政策链接内容（公开仓库 GitHub 链接）。

This document is the source of the in-app Privacy Policy entry (Credits & Licenses → Privacy Policy) and the public privacy-policy URL for the Vibe Lab / PICO Space Program submission form.

---

## 简体中文

《抽象名画馆 · 黄团修复师》是一款完全离线运行的空间解谜游戏。我们不注册账号，不收集、不上传任何个人信息。

1. **网络与权限**：应用不申请 `android.permission.INTERNET` 权限。六幅名画、环境贴图、3D 模型、音频、字体与脚本全部随安装包内置，运行时不访问网络。应用仅声明 `android.permission.VIBRATE`（普通权限，安装时自动授予），用于三类谜题的本地短震动反馈，不采集任何数据。
2. **数据存储**：游戏进度、设置与语言偏好仅保存在设备应用私有存储中（Android 宿主为应用私有 `SharedPreferences`，浏览器环境为 `localStorage`），不会上传到任何服务器；`android:allowBackup="false"` 已关闭系统备份。
3. **文件导入与导出**：导出存档 JSON 与保存终章分享卡图片由你主动点击触发，文件写入设备「下载 / MemeMuseum」目录（MediaStore.Downloads，无需存储权限）；导入存档仅读取你通过系统文件选择器主动选择的 JSON 文件。
4. **第三方共享**：应用不含统计分析、广告、崩溃上报或任何数据收集 SDK，不与任何第三方共享你的数据。游戏使用的画作（Wikimedia Commons 公有领域 / PD-Art 扫描）、环境素材与音频（Poly Haven、Kenney、OpenGameArt、Freesound 的 CC0 素材）、字体（Noto Serif SC，SIL OFL 1.1）与 three.js（MIT）均为公有领域、CC0 或开源许可素材，完整清单见 `ASSET_CREDITS.md` 与 `web/art/CREDITS.json`。
5. **查询、更正与删除**：你可以在应用内「设置 → 清除全部进度」删除全部游戏进度；卸载应用会清除所有应用私有数据。存档为本地 JSON 结构，你也可以通过导出/导入自行备份或迁移。
6. **联系与投诉**：如对本政策或数据处理有任何疑问、意见或投诉，可通过项目 GitHub 仓库 <https://github.com/Boulea7/meme-museum-xr> 的 Issues 联系开发者。提交表单所需的联系邮箱由创作者本人在提交时提供，不在本公开仓库中记录。

## English

**Meme Museum: Blob Restorer** is a fully offline spatial puzzle game. It has no accounts and does not collect or upload any personal information.

1. **Network and permissions**: the app does not request `android.permission.INTERNET`. The six paintings, environment textures, 3D models, audio, fonts and scripts are bundled in the installation package and the game never accesses the network at runtime. The only declared permission is `android.permission.VIBRATE` (a normal permission granted at install time), used for short local haptic cues across the three puzzle types; it collects no data.
2. **Data storage**: game progress, settings and language preferences are stored only in app-private storage on the device (app-private `SharedPreferences` in the Android host, `localStorage` in a browser) and are never uploaded to any server. System backup is disabled (`android:allowBackup="false"`).
3. **Import and export**: exporting the save JSON or saving the finale share-card image happens only when you tap the action; files are written to the device `Downloads/MemeMuseum` folder via MediaStore.Downloads (no storage permission required). Import reads only a JSON save file you explicitly choose through the system file picker.
4. **Third-party sharing**: the app includes no analytics, advertising, crash-reporting or data-collection SDK and shares no data with any third party. The paintings (public-domain / PD-Art scans from Wikimedia Commons), environment assets and audio (CC0 from Poly Haven, Kenney, OpenGameArt and Freesound), the Noto Serif SC font (SIL OFL 1.1) and three.js (MIT) are public-domain, CC0 or open-source material; see `ASSET_CREDITS.md` and `web/art/CREDITS.json` for the full ledger.
5. **Access, correction and deletion**: use Settings → Clear all progress to erase all game progress in the app; uninstalling the app removes all app-private data. Saves are local JSON and can be backed up or moved with Export/Import.
6. **Contact and complaints**: for questions, feedback or complaints about this policy or data handling, open an issue on the project GitHub repository <https://github.com/Boulea7/meme-museum-xr>. Any submission contact email is provided by the creator in the submission form and is not recorded in this public repository.
