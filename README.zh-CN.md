# SoulDesk · 栖灵

把自己的 2D 立绘放到 Windows 桌面。可以先和紫汐一起专注 25 分钟，也可以导入一张猫咪 PNG，给它写几句本地台词。默认离线，无需注册。

[Windows 安装包](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.3/SoulDesk-Setup.exe) · [便携 ZIP](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.3/SoulDesk-Windows.zip) · [Creator Skill](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.3/SoulDesk-Creator.zip) · [紫汐角色包](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.3/zixi.petpack) · [校验值](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.3/SHA256SUMS.txt) · [创作指令生成器](https://tance-mang.github.io/SoulDesk/)

<img src="docs/demo.gif" width="200" alt="紫汐动作预览"> <img src="docs/studio.png" width="540" alt="Windows 实际运行截图">

[本机任务联动说明](docs/codex-link.md) · 右键勾选「同步 Codex 任务」。可选功能，依赖本地任务记录。

## 第一次使用

Windows x64 公开测试版。安装文件未签名，系统可能提示未知发布者。用 `Get-FileHash .\SoulDesk-Setup.exe` 核对 SHA256。安装到当前用户的本地 Programs 目录，通过开始菜单打开。便携包需完整解压后启动 SoulDesk.exe。两种方式都使用本机用户数据目录。

- 拖动定位，点击互动，双击聊天。右键打开工坊、投喂、睡眠、专注或退出。开启穿透或隐藏后，点击托盘图标恢复。
- 右键 → 栖灵工坊 → 我的桌宠，可切换 Miso、导入或导出角色包。将透明 PNG、GIF 或 WebP 拖到角色上可直接创建。建议使用透明图，纯色背景会尝试从角落去除。
- 在形象与动作中选择动作，按文件名顺序导入帧，预览和设置帧率。缺失动作回退到 idle。人格实验室可改名、设定称呼、调整滑块和短句，保存后生效。
- 默认聊天使用本地短句。要用模型，在模型与用量中先设置 Base URL（例如本机 Ollama 的 `http://localhost:11434/v1`），再填已安装的模型名。远端需 HTTPS 和兼容 Chat Completions 的流式接口，按需保存密钥，开启 AI 并点击测试。切换地址会移除旧密钥。主动发言需另行开启，话量为 0 时不触发。
- 每次请求按 UTF-8 字节和最大输出预留预算，响应含用量时更新，失败时保留预扣。此估算不能替代服务商账单。绘图工具独立计费。语音页可启用 Windows SAPI 朗读，听写用 Win + H。

## 用 AI 创作

解压 Skill ZIP，把整个 `souldesk-creator` 放入 `~/.codex/skills/`，重新打开会话。制作工具需要 Python 3.10+ 与 Pillow，执行 `python -m pip install Pillow`。也可直接使用 [CLI 和角色包规范](souldesk-creator/references/pack.md)。

> $souldesk-creator 做一只戴围巾的像素狐狸，平时安静，给它走路和看书动作。交付预览和 .petpack。

支持绘图的宿主可按视觉档案生成素材。没有绘图能力时先输出绘图指令，获得图片后继续打包。已有图片可直接使用工坊。[紫汐制作过程](examples/zixi/zixi-creation.md) · [概念板](examples/zixi/concept.png) · [单图小猫](examples/miso.png)

## 项目结构与开发

|位置|用途|
|---|---|
|desktop.py / engine.py|Qt 桌面、工坊、SQLite、预算及模型通信|
|souldesk-creator/|通用 Skill、CLI 和共用校验器|
|examples/|紫汐、小猫与素材来源|
|docs/|静态网站及真实界面截图|
|Setup.cs / release.py|当前用户安装器、角色包和校验文件|

Windows x64、Python 3.13、.NET Framework 4.8，在仓库根目录运行

```powershell
python -m pip install -r requirements.txt
python -m unittest -v
python desktop.py --smoke
python desktop.py
# 从托盘退出后构建
./build.ps1
```

产物在 release/。开发事件默认关闭，启用后在 %LOCALAPPDATA%\SoulDesk\event.txt 写入 start、done、failed 或 approval（ASCII），每次只消费一个动作。同一 Windows 用户下的其他进程也能写入此文件。

## 测试范围与已知限制

Windows 测试覆盖 10 个工坊页面加载、25 个动作绘制、角色切换、本地聊天、安装器隔离解压、单图和多帧校验、预算、非法包及本地模拟 SSE。打包版测试结束前工作集约 172 MiB，尚未测长期空闲 CPU。真实云端服务、麦克风、系统语音、多屏和高 DPI 组合未全面验证。

紫汐有 25 个独立姿势，走路两帧，离线复用坐姿。大部分动作由单姿势配合程序运动。暂不支持分层骨骼编辑、应用内直接生图、内置语音识别、第三方可执行插件或独立卸载器。界面中英可切换，角色文本保留原语言。卸载请先退出，删除 %LOCALAPPDATA%\Programs\SoulDesk 和开始菜单快捷方式。数据另见 [隐私](PRIVACY.md)。

[安全](SECURITY.md) · [贡献](CONTRIBUTING.md) · [MIT 代码许可](LICENSE) · [素材说明](examples/zixi/zixi-creation.md)

## English

Download the [installer](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.3/SoulDesk-Setup.exe) or extract the [portable archive](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.3/SoulDesk-Windows.zip) on Windows x64. Unsigned beta. Drag to move, right-click for Studio, double-click to chat. Click the tray icon to restore input. Drop transparent art on the pet or import a pack in My pets. Local phrases work offline. Configure a trusted streaming Chat Completions endpoint to enable AI. Proactive speech is opt-in.

Extract the [Creator Skill](https://github.com/tance-mang/SoulDesk/releases/download/v1.0.0-beta.3/SoulDesk-Creator.zip) into ~/.codex/skills and restart your agent. Install Pillow and ask $souldesk-creator to create a pet from text or art. [CLI guide](souldesk-creator/references/pack.md). Most poses use procedural motion. Image generation requires an external host. Cloud providers, speech and multi-monitor behavior need further testing.

