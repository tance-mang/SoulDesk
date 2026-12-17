# SoulDesk · 栖灵

把自己的 2D 立绘放到 Windows 桌面。可以先和紫汐一起专注 25 分钟，也可以导入一张猫咪 PNG，给它写几句本地台词。默认离线，无需注册。

[Windows 安装包](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.6/SoulDesk-Setup.exe) · [便携 ZIP](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.6/SoulDesk-Windows.zip) · [Creator Skill](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.6/SoulDesk-Creator.zip) · [紫汐角色包](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.6/zixi.petpack) · [校验值](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.6/SHA256SUMS.txt) · [创作指令生成器](https://tance-mang.github.io/SoulDesk/)

<img src="docs/demo.gif" width="200" alt="紫汐动作预览"> <img src="docs/studio.png" width="540" alt="Windows 实际运行截图">

[本机任务联动说明](docs/codex-link.md) · 右键勾选「任务同步」。可选功能，依赖本地任务记录。

## 第一次使用

Windows x64 公开测试版。安装文件未签名，系统可能提示未知发布者。用 `Get-FileHash .\SoulDesk-Setup.exe` 核对 SHA256。安装到当前用户的应用目录，通过开始菜单打开。便携包需完整解压后启动 souldesk-native.exe。两种方式都使用本机用户数据目录。

- 拖动定位，点击互动，双击聊天。右键打开工坊、投喂、睡眠、专注或退出。开启穿透或隐藏后，点击托盘图标恢复。
- 右键 → 栖灵工坊 → 我的桌宠，可切换 Miso、导入或导出角色包。将透明 PNG、GIF 或 WebP 拖到形象工坊可直接创建。建议使用透明图，纯色背景会尝试从角落去除。
- 在形象与动作中选择动作，按文件名顺序导入帧，预览和设置帧率。缺失动作回退到 idle。人格实验室可改名、设定称呼、调整滑块和短句，保存后生效。
- 默认聊天使用本地短句。要用模型，在模型与用量中先设置 Base URL（例如本机 Ollama 的 `http://localhost:11434/v1`），再填已安装的模型名。远端需 HTTPS 和兼容 Chat Completions 的流式接口，按需保存密钥，开启 AI 并点击测试。切换地址会移除旧密钥。主动发言需另行开启，话量为 0 时不触发。
- 每次请求按 UTF-8 字节和最大输出预留预算，响应含用量时更新，失败时保留预扣。此估算不能替代服务商账单。绘图工具独立计费。语音页可启用 Windows SAPI 朗读，听写用 Win + H。

## 用 AI 创作

解压 Skill ZIP，把整个 `souldesk-creator` 放入 `~/.codex/skills/`，重新打开会话。制作工具需要 Python 3.10+ 与 Pillow，执行 `python -m pip install Pillow`。也可直接使用 [CLI 和角色包规范](souldesk-creator/references/pack.md)。

> $souldesk-creator 做一只戴围巾的像素狐狸，平时安静，给它走路和看书动作。交付预览和 .petpack。

支持绘图的宿主可按视觉档案生成素材。没有绘图能力时先输出绘图指令，获得图片后继续打包。已有图片可直接使用工坊。[紫汐制作过程](examples/zixi/zixi-creation.md) · [概念板](examples/zixi/concept.png) · [单图小猫](examples/miso.png)

## 技术架构与迁移

|路径|用途|
|---|---|
|src-tauri/src/main.rs|窗口、托盘、数据迁移、权限受限的 IPC 命令|
|src-tauri/src/chat.rs|Rust HTTP、SQLite、流式对话、预算、Windows DPAPI|
|src-tauri/src/pack.rs、link.rs|角色包校验、本地任务事件|
|src/|React 19、TypeScript、Canvas 2D、Vite|
|souldesk-creator/|Python CLI、图片处理、Skill 和协议|
|examples/|紫汐与小猫|
|desktop.py、engine.py、codex_link.py、build.ps1|保留的 Python + Qt 版|

首次启动在 %LOCALAPPDATA%/SoulDeskNative 建立独立数据目录。若发现旧版设置，程序会复制可读取的角色包、设置、SQLite 快照与当前 Windows 用户的加密密钥。旧版数据留在 %LOCALAPPDATA%/SoulDesk。两边的后续编辑不会自动互相更新。退出旧版可以避免同时显示两个角色。还原旧版时退出 Native，再启动 Qt。

## 在 Windows 上开发

需要 Visual Studio C++ 工具、Windows SDK、Rust MSVC、Node 24、WebView2。仓库保留 Cargo.lock 和 package-lock.json。Python 3.13 用于 Skill、兼容性测试和发行打包。

~~~powershell
npm ci
npm run tauri dev
# 退出开发窗口后执行
python -m pip install -r requirements.txt
python -m unittest -v
cargo test --manifest-path src-tauri/Cargo.toml --release --locked
npm run tauri build -- --bundles nsis
./scripts/Test-Desktop.ps1 -Exe src-tauri/target/release/souldesk-native.exe
./scripts/Package-Native.ps1
~~~

设置了 CARGO_TARGET_DIR 时使用该目录代替 src-tauri/target。发行文件位于 native-release/。开发事件默认关闭。开启后可向 %LOCALAPPDATA%/SoulDeskNative/event.txt 写入 start、done、failed 或 approval（ASCII）。同一 Windows 用户的其他进程也能触发这四个动作。

## 验证与限制

自动测试检查预算、DPAPI、非法角色包、两款样例包往返、事件解析、SQLite 隔离和旧数据迁移。桌面自测在隔离目录检查 Canvas 像素、14 个工坊入口、聊天输入框、单图建包、切换及离线记录。测试边界见 [Windows 验收记录](docs/windows-validation.md)。

开启任务同步后，工作与等待确认期间暂停漫游和主动搭话。仍属测试版。紫汐的[走路和跑步](docs/gait.gif)各有 8 帧，步幅跟随窗口位移，离线复用坐姿。图层按位置合成为 PNG 帧，未实现骨骼绑定和独立图层时间轴。生图使用外部宿主，听写依赖 Windows，朗读依赖 WebView2 可用的本地声音。暂未提供可执行插件。通过 Windows 已安装的应用卸载。数据保留说明见 [隐私](PRIVACY.md)。

[安全](SECURITY.md) · [贡献](CONTRIBUTING.md) · [MIT 代码许可](LICENSE) · [素材说明](examples/zixi/zixi-creation.md)

## English

Download the [installer](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.6/SoulDesk-Setup.exe) or extract the [portable archive](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.6/SoulDesk-Windows.zip) on Windows x64. Unsigned beta. Drag to move, right-click for Studio, double-click to chat. Click the tray icon to restore input. Drop transparent art in Studio’s Create view or import a pack in My pets. Local phrases work offline. Configure a trusted streaming Chat Completions endpoint to enable AI. Proactive speech is opt-in.

Extract the [Creator Skill](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.6/SoulDesk-Creator.zip) into ~/.codex/skills and restart your agent. Install Pillow and ask $souldesk-creator to create a pet from text or art. [CLI guide](souldesk-creator/references/pack.md). Most poses use procedural motion. Image generation requires an external host. Cloud providers, speech and multi-monitor behavior need further testing.


Native uses Tauri 2, Rust, React and TypeScript. On first launch it imports a snapshot from the Qt profile into %LOCALAPPDATA%/SoulDeskNative. The original Qt version and its files are retained. Subsequent changes stay separate. See [Windows validation](docs/windows-validation.md).
