<div align="center">

# FlowIsle

**屏幕顶部的灵动岛专注计时器 · Windows 增强版**

*专注时在，需要时隐，从不打扰。*

[![Release](https://img.shields.io/github/v/release/yunmin311/flow-isle?style=flat-square&color=0E6B8A)](https://github.com/yunmin311/flow-isle/releases)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D4?style=flat-square&logo=windows)](https://github.com/yunmin311/flow-isle/releases)
[![Tauri](https://img.shields.io/badge/Tauri-2.x-24C8DB?style=flat-square&logo=tauri)](https://tauri.app/)
[![Vue](https://img.shields.io/badge/Vue-3.5-42B883?style=flat-square&logo=vuedotjs)](https://vuejs.org/)
[![License](https://img.shields.io/badge/License-Apache--2.0-10B981?style=flat-square)](LICENSE)

<br />

![FlowIsle Promo Preview](image/flowisle-demo.gif)

<sub>🎬 完整 1080p 60fps 宣传片（Remotion 渲染）：<a href="https://github.com/yunmin311/flow-isle/releases/download/v3.0.0/FlowIsle-v3.0.0-promo-1080p.mp4">下载 / 观看 FlowIsle-v3.0.0-promo-1080p.mp4</a></sub>

</div>

---

> FlowIsle 是一款 Windows 优先的桌面灵动岛专注工具，基于 [FocusIsland](https://github.com/ipfred/focus-island)（Apache-2.0）深度演化。`v3.2.0` 为 **Mineral Glass × Pixel Craft** 加入 Windows 实时 Liquid Glass 折射、Bayer 4×4 像素场景和统一的 Bento 玻璃卡片，将番茄专注、多态实时灵动岛、像素宠物伴侣、待办清单、累计打卡、专注电台、系统通知/邮件镜像、剪贴板历史（文本 + 截图）与备忘录收纳在一个轻盈、无打扰的顶部浮岛之中。

---

## 核心特性

### 1. 多态实时灵动岛 & Mineral Glass 视觉体系
- **多态实时胶囊**：常驻、停靠、隐藏自由切换；随专注计时、声景电台播放与未读通知动态延展，截图捕获后自动弹出带缩略图快捷跳转横幅。
- **不遮挡工作流**：鼠标靠近自动隐避并启用窗口点击穿透，支持独立调节岛与面板透明度、失焦自动淡隐。
- **Mineral Glass × Pixel Craft**：6 套低饱和高净度全局主题（极简黑白 / 海盐深蓝 / 冰川琉璃 / 松林苔影 / 暮云淡紫 / 星夜靛青，浅/深共 12 套配色）与 3 档纯静玻璃材质（微雾凝霜 / 清透琉璃 / 静谧哑光），全站无凹槽、低眩光，搭配双色调精细像素图标与专属 FlowIsle 像素浮岛徽标。

### 2. 独立 Bento 首页 & 精简 4 格导航
- **一屏掌控全局**：首页聚合专注主控 × 像素伴侣、实时消息预览、电台一键播、核心专注队列、今日专注脉搏与置顶「积累打卡」快捷芯片。
- **精简 4 格底栏**：聚焦「首页 / 清单 / 消息 / 足迹」四大核心区；剪贴板、电台、设置与伴侣相册收纳于顶栏随时呼出。

### 3. 像素宠物伴侣与动态场景养成
- **常驻陪伴与互动**：22 位像素小动物伴侣，支持自定义伴侣昵称、柔和像素呼吸动效、点击轻拍互动、像素爱心反馈与物种专属台词气泡，陪伴时长累计可解锁成长阶段与纪念相册。
- **专注星光兑换动态背景**：每专注 1 分钟累计 1 星光（不扣减专注统计），可兑换 22 套伙伴场景与 15+ 套高级动态背景（星光闪烁、营火萤光、花瓣轻飘、海蓝气泡、细雨虹光、咖啡热气、晶石微尘等纯 CSS/SVG 轻量化氛围动效），随时为任意伙伴自由搭配。
- **跨窗口事件联动**：当收到新邮件、系统通知、播放专注电台或切换专注/休息阶段时，顶部灵动岛与面板内的像素伴侣会实时呈现对应像素表情（信封、音符、爱心、休眠等）。

### 4. 专注计时、待办清单与累计打卡
- **番茄钟状态机**：专注 / 休息自动切换，支持暂停、提前完成、提前休息与统计回滚（取消完成时同步回退当日专注数据）。
- **新版待办清单 & 备忘录**：圆角胶囊筛选轨、悬浮快速录入栏、左侧分组色条、子项进度与历史累计完成次数徽章，并与 Markdown 备忘录一键切换。
- **足迹三标签中枢**：集「专注数据（7 日像素节奏 ⇄ 热力日历 + 里程碑徽章）」「累计打卡（自定义习惯 +1 与自动汇总任务累计完成榜）」「伙伴相册」于一体。

### 5. 剪贴板中心、毫秒级通知镜像 & 多账号邮件直连
- **剪贴板历史中心（文本 ⇄ 截图）**：复用 Win32 剪贴板序列号监听，统一收纳文本/链接/代码历史与高分辨率截图，支持一键复制、置顶、搜索与直转待办/备忘。
- **Windows 通知镜像与免打扰监测**：毫秒级读取 `wpndatabase.db` 通知记录，自动抑制系统截图工具重复纯文本弹窗；通过 WinRT/WNF 实时检测 Windows 11 免打扰状态。
- **多账号 IMAP 邮件直连阅读**：支持 QQ、163、126、Gmail、Outlook 及自定义 IMAP，内置安全 HTML 净化阅读器，授权码安全存储于 Windows 凭据管理器。

### 6. 定制像素 LCD 声景电台
- **定制播放器 + 5 频段一屏选台**：保留 12 柱像素 LCD 频谱屏与分段像素音量条，搭配顶栏 `‹ / ›` 一键切台与「专注 / 氛围 / Lo-Fi / 爵士 / 导入」5 频段紧凑选台，支持 M3U/PLS、本地音频与外部音视频提取。

---

## 下载与使用

前往 **[FlowIsle Releases](https://github.com/yunmin311/flow-isle/releases)** 下载最新版本：

- **便携可执行版**：下载 `FlowIsle-v3.2.0-windows-x64-portable.zip`，解压后直接运行 `FlowIsle.exe`（Windows 10/11，需已安装系统自带的 WebView2 Runtime）。
- **检查更新**：Windows 便携版可在设置中检查 `yunmin311/flow-isle` Releases，下载更新包并在 SHA-256 校验通过后重启完成热更新。也可打开 Release 页面手动下载，并对照 `SHA256SUMS.txt` 核验文件。

> **说明**：应用标识 `com.focus-island.desktop` 目前作为兼容标识保留，以确保既有用户的数据目录与配置平滑延续。

---

## 本地开发与源码构建

### 环境要求
- Windows 10 / 11
- Node.js 18+
- Rust 1.80+
- Visual Studio C++ Build Tools
- Microsoft Edge WebView2 Runtime

### 运行与打包

```powershell
# 安装前端依赖
npm install

# 开发模式（前端热更新 + Rust 后端）
npm run dev

# 构建 Release 单文件可执行程序
npx tauri build --no-bundle
```

构建产物位于：

```text
src-tauri/target/release/focus-island.exe
```

如需生成 NSIS / MSI 安装包：

```powershell
npm run build
```

---

## 数据与隐私

- **完全本地存储**：设置、任务、备忘录、通知记录与统计数据均保存在本机 `%APPDATA%\com.focus-island.desktop\focus-island`。
- **剪贴板截图保护**：截图仅保存在上述目录的 `screenshots` 子目录中，不上传云端；上限 20 张、自动清理超过 7 天的记录，不回采启动前的历史剪贴板，可在通知页随时关闭自动收集或一键清空。
- **邮箱凭据安全**：IMAP 授权码保存在 Windows 凭据管理器（target 为 `FocusIsland/Email`），不写入明文配置文件；仅读取发件人、主题与时间元数据。
- **无额外云端追踪**：除用户主动配置的 IMAP 邮箱与电台音频源外，不连接任何第三方账号或遥测服务。

---

## 许可证与上游归属

- 本项目基于 [ipfred/focus-island](https://github.com/ipfred/focus-island)（v2.9.0，Apache License 2.0）进行 Windows 专属增强与界面重构。
- 原项目版权归 FocusIsland contributors 所有；本仓库完整保留 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)，所有修改部分同样依据 **Apache License 2.0** 分发。
- `FocusIsland` / `专注岛` 名称、Logo 与上游品牌素材归原项目所有；**FlowIsle** 为独立衍生项目，与上游无官方隶属关系。
