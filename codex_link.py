"""Local, optional Windows companion. No network, prompts or result payloads."""

from pathlib import Path
import os, re, time
import psutil, win32gui, win32process, win32con

HEADER = re.compile(
    rb'^\{"timestamp":"[^"]{1,40}",(?:"ordinal":[0-9]+,)?"type":"event_msg","payload":\{"type":"([a-z_]+)"'
)
EVENTS = {
    b"task_started": "busy",
    b"task_complete": "done",
    b"turn_aborted": "paused",
    b"exec_approval_request": "approval",
    b"apply_patch_approval_request": "approval",
    b"request_user_input": "approval",
    b"exec_command_begin": "busy",
    b"task_failed": "failed",
}


def read_events(path, offset):
    # Only inspect the event header. Ignore partial trailing records.
    with path.open("rb") as f:
        end = f.seek(0, 2)
        if offset is None or end < offset or end - offset > 2097152:
            offset = max(0, end - 2097152)
            f.seek(offset)
            if offset:
                f.readline()
        else:
            f.seek(offset)
        found = []
        while f.tell() < end:
            pos = f.tell()
            header = f.readline(160)
            tail = header
            while tail and not tail.endswith(b"\n"):
                tail = f.readline(65536)
            if not tail:
                return pos, found
            m = HEADER.match(header)
            if m and m[1] in EVENTS:
                found.append(EVENTS[m[1]])
        return f.tell(), found


class Sessions:
    def __init__(self, root=None):
        self.root = (
            root
            or Path(os.environ.get("CODEX_HOME", Path.home() / ".codex")) / "sessions"
        )
        self.cache = {}
        self.latest = None
        self.scan = 0

    def poll(self):
        now = time.time()
        if now >= self.scan:
            self.scan = now + 8
            # A resumed thread can live under an earlier date.
            for path in self.root.glob("*/*/*/rollout-*.jsonl"):
                if path.is_symlink():
                    continue
                try:
                    if now - path.stat().st_mtime < 7200:
                        self.cache.setdefault(path, (None, None, None))
                except OSError:
                    pass
        pending = []
        for p, (stamp, offset, state) in list(self.cache.items()):
            try:
                st = p.stat()
                if now - st.st_mtime > 7200:
                    del self.cache[p]
                    continue
                if stamp == st.st_mtime_ns and offset == st.st_size:
                    continue
                cursor, changes = read_events(p, offset)
                if changes:
                    state = changes[-1]
                    if (
                        offset is not None
                        or now - st.st_mtime < 12
                        or state in ("busy", "approval")
                    ):
                        pending.append((st.st_mtime_ns, state))
                self.cache[p] = (st.st_mtime_ns, cursor, state)
            except OSError:
                self.cache.pop(p, None)
        active = [s for _, _, s in self.cache.values()]
        status = (
            "approval"
            if "approval" in active
            else "busy"
            if "busy" in active
            else max(pending)[1]
            if pending
            else None
        )
        return status


def windows():
    """Only track visible application windows. No titles or screenshots."""
    handles = set()

    def visit(h, _):
        if not win32gui.IsWindowVisible(h) or win32gui.IsIconic(h):
            return
        try:
            if not win32gui.GetClassName(h).startswith("Chrome_WidgetWin"):
                return
            pid = win32process.GetWindowThreadProcessId(h)[1]
            if psutil.Process(pid).name().lower() not in ("chatgpt.exe", "codex.exe"):
                return
            x, y, r, b = win32gui.GetWindowRect(h)
            if r - x >= 76 and b - y >= 76:
                top = bool(
                    win32gui.GetWindowLong(h, win32con.GWL_EXSTYLE)
                    & win32con.WS_EX_TOPMOST
                )
                if top or (r - x >= 420 and b - y >= 340):
                    handles.add(h)
        except (psutil.Error, OSError, win32gui.error):
            pass

    win32gui.EnumWindows(visit, None)
    return handles


STATES = {
    "busy": ("typing", "正在处理任务", "Working"),
    "approval": ("thinking", "等待你的确认", "Waiting for input"),
    "done": ("celebration", "本轮已结束", "Turn finished"),
    "paused": ("sit", "本轮已中断", "Interrupted"),
    "failed": ("sad", "任务出错了", "Task failed"),
}


class Link:
    def __init__(self, pet, prefs, root):
        self.pet = pet
        self.prefs = prefs
        self.root = root
        self.seen = set()
        self.sessions = Sessions()
        self.last = None
        self.pulse = 0

    def step(self):
        if not self.prefs.get("codex_link"):
            return
        p = self.pet
        current = windows()
        opened = current - self.seen
        self.seen = current
        if opened:
            p.hidden = False
            p.flags()
            p.clamp()
            if not p.sleep:
                p.act("wave")
        state = self.sessions.poll()
        if not state:
            if self.last in ("busy", "approval"):
                self.last = None
                p.tray.setToolTip("SoulDesk")
            return
        action, zh, en = STATES[state]
        message = en if self.prefs["en"] else zh
        now = time.monotonic()
        changed = state != self.last
        self.last = state
        if changed:
            p.tray.setToolTip("SoulDesk · " + message)
            (self.root / "link-status.txt").write_text(state, encoding="ascii")
        if p.drag is not None or p.hidden or p.block or p.sleep or p.job or p.focus:
            return
        if changed or (
            state in ("approval", "busy")
            and now >= self.pulse
            and p.action
            in (
                "idle",
                "sit",
                "blink",
                "sleep",
                "typing",
                "thinking",
                "reading",
                "walk",
                "run",
            )
        ):
            p.act(action, 4)
            self.pulse = now + 3
            if changed and not self.prefs["quiet"]:
                p.say(message)
