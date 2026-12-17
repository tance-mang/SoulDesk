# Local data

%LOCALAPPDATA%\SoulDeskNative holds plain SQLite history, editable memories, usage, preferences, pet packs and backups. The API key is encrypted with Windows DPAPI. Removing a pet retains history and a backup. Quit and remove the data folder to erase everything.

Chat, matching memories if enabled, and character instructions go to the chosen model endpoint when AI is enabled. Proactive AI is separately opt-in. Local animation uses no model. Win + H is a Windows feature subject to system privacy settings. Fullscreen detection checks foreground window geometry and class. No screen capture. External art tools have their own policies. Review all character text and images before exporting or using with AI.

Optional Codex link scans recent local rollout files and matches event headers only. It checks visible ChatGPT/Codex window geometry, without recording titles or screenshots. Native keeps the state in memory. The Qt build writes link-status.txt. Native imports a local snapshot of the Qt profile on first launch. To erase both profiles remove both SoulDesk and SoulDeskNative data directories after quitting. Disable it from the tray menu.
