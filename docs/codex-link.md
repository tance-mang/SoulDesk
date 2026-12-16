# Windows 本机联动

右键桌宠 → 同步 Codex 任务。首次使用默认关闭。开启后，SoulDesk 约每 1.5 秒检查一次本机 ChatGPT 或 Codex 桌面窗口。新出现或从最小化恢复的主窗口，以及由同一应用创建的符合尺寸条件的置顶小窗，都会唤出已隐藏的桌宠。置顶小窗检测可能误判，也可能漏掉内置伙伴。这是独立窗口，无法更换云端选择或读取内置伙伴开关。

启动参数 `--follow` 让 SoulDesk 先隐藏在托盘，等待窗口出现。可以把带此参数的快捷方式放入当前用户的 Windows 启动目录。退出托盘程序后监听会停止，手动启动或下次登录恢复。关闭联动时可以同时删除该快捷方式。

联动仅用于显示。读取 CODEX_HOME（默认 ~/.codex）下 sessions 按日期存放的 rollout JSONL 文件，在内存里逐行跳过正文，只匹配事件头。首次每份读取最近约 2 MiB，之后按增量读取。不会将对话、命令、输出、路径或任务名发送给模型。最近状态保存在 %LOCALAPPDATA%/SoulDesk/link-status.txt。关闭联动即停止监听。

|事件|动作|
|---|---|
|task_started|敲键盘|
|task_complete|庆祝，表示本轮结束|
|turn_aborted|坐下暂停|
|task_failed|难过|
|exec_approval_request、apply_patch_approval_request、request_user_input|思考|

本地记录格式可能变化。并非所有客户端都会产生上述事件。仅在本地有对应记录时同步。多个任务以等待确认、工作中、最近结束的顺序显示。忽略两小时没有写入的记录。睡眠、专注、隐藏和拖拽时优先保留用户操作。
