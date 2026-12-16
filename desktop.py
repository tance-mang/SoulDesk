import sys, os, time, random, math, shutil, json, uuid, threading
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE / "souldesk-creator/scripts"))
from creator import ACTIONS, traits, frames, read, save, make
import engine, psutil, win32gui, win32api, win32com.client, pythoncom
from PySide6.QtCore import *
from PySide6.QtGui import *
from PySide6.QtWidgets import *

app = QApplication(sys.argv)
app.setQuitOnLastWindowClosed(False)
app.setWindowIcon(QIcon(str(BASE / "app.ico")))
test = "--smoke" in sys.argv
root = (
    Path.cwd() / "test-data" if test else Path(os.environ["LOCALAPPDATA"]) / "SoulDesk"
)
pets = root / "pets"
pets.mkdir(parents=True, exist_ok=True)
cfg = root / "settings.json"
db = engine.db(root)
P = dict(
    current="zixi",
    size=180,
    top=True,
    ghost=False,
    gravity=False,
    fullscreen=True,
    roam=True,
    dark=False,
    en=not QLocale.system().name().startswith("zh"),
    mode=0,
    quiet=False,
    start=23,
    end=8,
    delay=45,
    limit=3,
    budget=6000,
    max=400,
    context=6,
    base="http://localhost:11434/v1",
    model="llama3.2",
    ai=False,
    voice=False,
    speed=0,
    volume=80,
    speaker=0,
    memory=False,
    events=False,
    codex_link=False,
    focus=25,
)
if cfg.exists():
    P.update(json.loads(cfg.read_text("utf8")))
else:
    for x in (BASE / "examples").rglob("*.petpack"):
        shutil.copyfile(x, pets / x.name)


def t(s):
    return s.split("|")[-1 if P["en"] else 0]


def persist():
    tmp = cfg.with_suffix(".tmp")
    tmp.write_text(json.dumps(P), "utf8")
    tmp.replace(cfg)


def info(s):
    b = QMessageBox()
    b.setWindowTitle("SoulDesk")
    b.setTextFormat(Qt.PlainText)
    b.setText(str(s))
    b.exec()


def wrap(fn):
    def call(*_):
        try:
            fn()
        except Exception as e:
            info(e)

    return call


def btn(label, fn):
    b = QPushButton(t(label))
    b.clicked.connect(wrap(fn))
    b.setCursor(Qt.PointingHandCursor)
    return b


def row(*items):
    w = QWidget()
    l = QHBoxLayout(w)
    l.setContentsMargins(0, 0, 0, 0)
    for i in items:
        l.addWidget(i)
    return w


def ask(msg):
    return QMessageBox.question(None, "SoulDesk", msg) == QMessageBox.Yes


def choose(ext):
    return QFileDialog.getOpenFileName(None, "SoulDesk", "", ext)[0]


def output(ext):
    return QFileDialog.getSaveFileName(None, "SoulDesk", "", ext)[0]


def view(s):
    l = QLabel(t(s))
    l.setWordWrap(True)
    l.setTextFormat(Qt.PlainText)
    return l


def theme():
    fg, bg, card, border = (
        ("#efe9ff", "#1e192d", "#302940", "#504263")
        if P["dark"]
        else ("#392953", "#f6f3fc", "#ffffff", "#ded6ee")
    )
    app.setStyleSheet(f"""
 QWidget{{font: 14px 'Microsoft YaHei UI';color:{fg}}}
 QDialog,QMainWindow,QScrollArea,QMenu,#body{{background:{bg}}}
 QLineEdit,QSpinBox,QComboBox,QTextEdit,QListWidget,QPlainTextEdit,QPushButton{{background:{card};border:1px solid {border};padding:7px;border-radius:9px}}
 QPushButton:hover,QListWidget::item:selected,QMenu::item:selected,#accent{{background:#7952c7;color:white}}
 QListWidget::item,QMenu::item{{padding:8px;border-radius:6px}}
 QScrollArea{{border:0}} #title{{font:bold 23px 'Microsoft YaHei UI';color:#a076ed}}
 QSlider::groove:horizontal{{height:5px;background:{border}}} QSlider::sub-page:horizontal{{background:#9864da}}
 QSlider::handle:horizontal{{background:#8c59df;width:16px;margin:-6px 0;border-radius:8px}}
 #bubble{{background:{card};border:1px solid #b890ec;border-radius:14px;padding:10px}}
 """)


def quiet():
    h = time.localtime().tm_hour
    a, b = P["start"], P["end"]
    return P["quiet"] or (a <= h < b if a <= b else h >= a or h < b)


def full():
    if not P["fullscreen"]:
        return False
    try:
        h = win32gui.GetForegroundWindow()
        return (
            win32gui.GetClassName(h) not in ("WorkerW", "Progman")
            and win32gui.GetWindowRect(h)
            == win32api.GetMonitorInfo(win32api.MonitorFromWindow(h, 2))["Monitor"]
        )
    except Exception:
        return False


class Pet(QWidget):
    stream = Signal(str, object, object)
    heard = Signal(str)

    def __init__(self):
        super().__init__()
        self.setAttribute(Qt.WA_TranslucentBackground)
        self.setAcceptDrops(True)
        self.b = QLabel(None, Qt.ToolTip | Qt.FramelessWindowHint)
        self.b.setObjectName("bubble")
        self.b.setTextFormat(Qt.PlainText)
        self.b.setWordWrap(True)
        self.b.setMaximumWidth(300)
        self.bt = QTimer(singleShot=True)
        self.bt.timeout.connect(self.b.hide)
        self.tray = QSystemTrayIcon(app.windowIcon(), self)
        self.tray.setToolTip("SoulDesk")
        self.tray.activated.connect(
            lambda r: self.restore() if r == QSystemTrayIcon.Trigger else None
        )
        self.tray.show()
        self.menu = QMenu()
        self.tray.setContextMenu(self.menu)
        self.stream.connect(self.receive)
        self.job = None
        self.studio = None
        self.chat = None
        self.drag = None
        self.hidden = False
        self.block = False
        self.sleep = False
        self.focus = 0
        self.last = time.time()
        self.next = self.last
        self.direction = 1
        self.voice = None
        self.tap = 0
        self.dy = 0
        if not self.path().exists():
            options = list(pets.glob("*.petpack"))
            if options:
                P["current"] = options[0].stem
            else:
                P["current"] = "miso"
                shutil.copyfile(BASE / "examples/miso.petpack", self.path())
        self.load()
        self.flags()
        rect = app.primaryScreen().availableGeometry()
        self.move(
            P.get("x", rect.right() - self.width() - 32),
            P.get("y", rect.bottom() - self.height() - 20),
        )
        if not app.screenAt(self.geometry().center()):
            self.move(rect.bottomRight() - QPoint(self.width(), self.height()))
        self.clamp()
        self.timer = QTimer()
        self.timer.timeout.connect(self.tick)
        self.timer.start(125)
        self.slow = QTimer()
        self.slow.timeout.connect(self.minute)
        self.slow.start(1000)
        self.say(
            t("双击聊天 · 右键打开工坊|Double-click to chat · Right-click for Studio")
        )

    def path(self):
        return pets / (P["current"] + ".petpack")

    def load(self):
        self.m, self.d = read(self.path())
        self.pix = {}
        for k, b in sorted(self.d.items()):
            a = QPixmap()
            a.loadFromData(b)
            self.pix.setdefault(k.split("-")[0], []).append(a)
        self.sleep = False
        self.act("wave")
        self.rebuild()
        persist()

    def flags(self):
        self.setWindowFlags(
            Qt.Tool
            | Qt.FramelessWindowHint
            | Qt.WindowDoesNotAcceptFocus
            | (Qt.WindowStaysOnTopHint if P["top"] else Qt.Widget)
            | (Qt.WindowTransparentForInput if P["ghost"] else Qt.Widget)
        )
        self.setFixedSize(P["size"] + 20, P["size"] + 25)
        self.setVisible(not self.hidden and not self.block)

    def restore(self):
        self.hidden = P["ghost"] = False
        self.flags()
        self.clamp()
        persist()

    def clamp(self, snap=False):
        r = (
            app.screenAt(self.geometry().center()) or self.screen()
        ).availableGeometry()

        def bound(x, l, h):
            return l if x < l + 18 * snap else h if x > h - 18 * snap else x

        self.move(
            bound(self.x(), r.x(), r.right() - self.width() + 1),
            bound(self.y(), r.y(), r.bottom() - self.height() + 1),
        )

    def remember(self):
        P.update(x=self.x(), y=self.y())
        persist()

    def act(self, a, seconds=2):
        self.action = a
        self.begin = time.time()
        self.until = self.begin + seconds
        self.update()

    def say(self, s):
        self.b.setText(s[:120])
        self.b.adjustSize()
        r = self.screen().availableGeometry()
        self.b.move(
            max(
                r.left(),
                min(
                    r.right() - self.b.width(),
                    self.geometry().center().x() - self.b.width() // 2,
                ),
            ),
            self.y() - self.b.height()
            if self.y() - self.b.height() > r.top()
            else self.geometry().bottom(),
        )
        if not self.hidden and not self.block:
            self.b.show()
            self.bt.start(4500)

    def paintEvent(self, e):
        p = QPainter(self)
        p.setRenderHint(QPainter.SmoothPixmapTransform)
        dt = time.time() - self.begin
        a = self.action
        seq = self.pix.get(a, self.pix["idle"])
        i = int(dt * self.m["fps"]) % len(seq)
        if a == "talking" and int(dt * 6) % 2:
            seq = self.pix["idle"]
            i = 0
        k = P["size"]
        bounce = (
            abs(math.sin(dt * 6)) * 17
            if a in ("happy", "celebration", "run", "wake")
            else 0
        )
        p.translate(self.width() / 2, self.height() - k / 2 - bounce - 2)
        if a in ("walk", "run") and self.direction < 0:
            p.scale(-1, 1)
        p.rotate(
            math.sin(dt * 6)
            * {"drag": 12, "wave": 6, "eating": 4, "walk": 4, "shy": 3}.get(a, 0)
        )
        h = k * (1 + 0.014 * math.sin(dt * 3))
        p.drawPixmap(QRectF(-k / 2, k / 2 - h, k, h), seq[i], QRectF(seq[i].rect()))
        p.end()

    def tick(self):
        if not self.isVisible():
            return
        now = time.time()
        a = self.action
        self.timer.setInterval(
            40
            if a in ("fall", "walk", "run", "happy", "drag", "wave", "celebration")
            else 500
            if a == "sleep"
            else min(160, 1000 // self.m["fps"])
        )
        if a == "fall":
            self.dy += 2
            self.move(
                self.x(),
                min(
                    self.y() + self.dy,
                    self.screen().availableGeometry().bottom() - self.height() + 1,
                ),
            )
            if self.geometry().bottom() >= self.screen().availableGeometry().bottom():
                self.clamp()
                self.remember()
                self.act("land", 0.6)
        elif now >= self.until:
            idle = now - self.last
            if self.sleep:
                self.act("sleep", 60)
            elif self.job:
                self.act("thinking")
            elif self.focus:
                self.act("reading", 5)
            elif idle > 600:
                self.act("sleep", 30)
            elif P["roam"] and random.randrange(100) < self.m["active"] // 3:
                self.act(
                    random.choice(
                        [
                            "walk",
                            "run" if self.m["active"] >= 70 else "sit",
                            "reading",
                            "stretch",
                        ]
                    ),
                    4,
                )
            elif idle > 120:
                self.act("sit", 8)
            elif a == "idle":
                self.act("blink", 0.17)
            else:
                self.act("idle", random.randint(4, 8))
        elif a in ("walk", "run"):
            x = self.x()
            self.move(x + self.direction * (4 if a == "run" else 2), self.y())
            self.clamp()
            if x == self.x():
                self.direction *= -1
        self.update()

    def minute(self):
        f = full()
        if f != self.block:
            self.block = f
            self.setVisible(not self.hidden and not f)
            self.b.hide()
        now = time.time()
        if self.focus and now >= self.focus:
            self.focus = 0
            self.act("celebration")
            self.say(t("专注完成，起来活动一下吧！|Focus complete! Stretch a little."))
        event = root / "event.txt"
        if P["events"] and event.exists() and event.stat().st_size <= 32:
            a = {
                "start": "typing",
                "done": "celebration",
                "failed": "sad",
                "approval": "thinking",
            }.get(event.read_bytes().decode("ascii", "ignore").strip())
            event.unlink()
            if a:
                self.act(a)
        if (
            self.hidden
            or f
            or self.sleep
            or quiet()
            or self.focus
            or self.job
            or not P["mode"]
            or not self.m["talk"]
        ):
            return
        if now - self.next >= P["delay"] * 60:
            self.next = now
            if random.randrange(100) < self.m["talk"]:
                if P["mode"] == 2 and P["ai"]:
                    wrap(
                        lambda: self.send(
                            t("简短问候一句|Offer a brief greeting"), True
                        )
                    )()
                else:
                    self.say(self.line())

    def line(self):
        return (
            random.choice(self.m["lines"])
            if self.m["logic"] < 70
            else self.m["lines"][-1]
        )

    def mousePressEvent(self, e):
        if e.button() == Qt.LeftButton:
            self.drag = e.globalPosition().toPoint() - self.pos()
            self.moved = False

    def mouseMoveEvent(self, e):
        if self.drag is not None:
            dest = e.globalPosition().toPoint() - self.drag
            if self.moved or (dest - self.pos()).manhattanLength() > 4:
                self.moved = True
                self.move(dest)
                self.act("drag", 60)
                self.b.hide()

    def mouseReleaseEvent(self, e):
        if self.drag is None:
            return
        self.drag = None
        self.last = time.time()
        if self.moved:
            self.clamp(True)
            self.remember()
            self.dy = 0
            self.act("fall" if P["gravity"] else "land", 0.65)
        elif self.sleep or self.action == "sleep":
            self.sleep = False
            self.act("wake")
        else:
            self.act(
                ("angry" if self.m["gentle"] < 50 else "shy")
                if self.last - self.tap < 1
                else (
                    "happy" if e.position().y() < self.height() * 0.64 else "surprised"
                )
            )
            self.tap = self.last
            self.say(self.line())

    def mouseDoubleClickEvent(self, e):
        self.drag = None
        self.openchat()

    def contextMenuEvent(self, e):
        self.menu.popup(e.globalPos())

    def dragEnterEvent(self, e):
        if e.mimeData().hasUrls():
            e.acceptProposedAction()

    def dropEvent(self, e):
        wrap(lambda: self.importfile(e.mimeData().urls()[0].toLocalFile()))()

    def rebuild(self):
        self.menu.clear()

        def item(label, fn):
            self.menu.addAction(t(label), wrap(fn))

        item("✦  " + self.m["name"], self.restore)
        item("聊天|Chat", self.openchat)
        item("栖灵工坊|Studio", self.openstudio)

        def toggle_link():
            P["codex_link"] = not P["codex_link"]
            persist()
            self.tray.setToolTip("SoulDesk")
            QTimer.singleShot(0, self.rebuild)

        link_item = self.menu.addAction(
            t("同步 Codex 任务|Sync Codex tasks"), wrap(toggle_link)
        )
        link_item.setCheckable(True)
        link_item.setChecked(P["codex_link"])
        item("投喂|Feed", lambda: self.act("eating"))
        item("睡觉 / 唤醒|Sleep / Wake", self.nap)
        item("专注 / 停止|Focus / Stop", self.pom)
        item("隐藏 / 恢复|Hide / Show", self.toggle)
        item("恢复鼠标交互|Restore input", self.restore)
        item("退出|Quit", app.quit)

    def toggle(self):
        if self.hidden:
            self.restore()
        else:
            self.hidden = True
            self.hide()
            self.b.hide()

    def nap(self):
        self.sleep = not self.sleep
        self.act("sleep" if self.sleep else "wake")

    def pom(self):
        self.focus = 0 if self.focus else time.time() + 60 * P["focus"]
        self.act("reading" if self.focus else "wave")
        self.say(t("专注开始|Focus started") if self.focus else t("已停止|Stopped"))

    def change(self, m, d):
        if self.job:
            raise ValueError("Stop chat first")
        file = pets / (m["id"] + ".petpack")
        if file.exists():
            shutil.copyfile(file, file.with_suffix(".bak"))
        save(file, m, d)
        P["current"] = m["id"]
        self.load()
        if self.chat:
            self.chat.close()
            self.chat = None
        if self.studio:
            self.page(self.nav.currentRow())

    def importfile(self, f):
        if not f:
            return
        if f.lower().endswith(".petpack"):
            m, d = read(f)
            if not ask(
                f"{m['name']}\n{m['source']}\n{len(d)} PNG · 0 permissions\n"
                + t("导入？|Import?")
            ):
                return
            if (pets / (m["id"] + ".petpack")).exists():
                a = QMessageBox.question(
                    None,
                    "SoulDesk",
                    t(
                        "已有此 ID。是＝覆盖并备份，否＝复制|Existing ID. Yes = replace with backup, No = copy"
                    ),
                    QMessageBox.Yes | QMessageBox.No | QMessageBox.Cancel,
                )
                if a == QMessageBox.Cancel:
                    return
                if a == QMessageBox.No:
                    m["id"] = make("")["id"]
        else:
            name, ok = QInputDialog.getText(
                None, "SoulDesk", t("角色名|Name"), text=Path(f).stem
            )
            if not ok:
                return
            m = make(name)
            d = {f"idle-{i:03}.png": b for i, b in enumerate(frames(f))}
        self.change(m, d)

    def history(self, mem=False):
        return db.execute(
            "select rowid,role,body from log where pet=? and (role='memory')=? order by rowid",
            (P["current"], mem),
        ).fetchall()

    def log(self, r, s):
        db.execute("insert into log values(?,?,?)", (P["current"], r, s))

    def openchat(self):
        if not self.chat:
            self.chat = w = QDialog()
            w.setWindowTitle(self.m["name"])
            w.resize(520, 530)
            l = QVBoxLayout(w)
            self.hist = QListWidget()
            self.hist.setWordWrap(True)
            l.addWidget(self.hist)
            self.draft = QPlainTextEdit()
            self.draft.setReadOnly(True)
            self.draft.setMaximumHeight(90)
            l.addWidget(self.draft)

            def again():
                for _, r, s in reversed(self.history()):
                    if r == "user":
                        self.send(s)
                        break

            def delete():
                if self.hist.currentRow() >= 0:
                    db.execute(
                        "delete from log where rowid=?",
                        (self.history()[self.hist.currentRow()][0],),
                    )
                    self.refresh()

            l.addWidget(
                row(
                    btn(
                        "复制|Copy",
                        lambda: app.clipboard().setText(self.hist.currentItem().text()),
                    ),
                    btn("删除|Delete", delete),
                    btn("重新生成|Retry", again),
                    btn("停止|Stop", lambda: self.job and self.job.cancel()),
                )
            )
            self.entry = QLineEdit()
            self.entry.setPlaceholderText(
                t("输入消息 · Win + H 听写|Message · Win + H dictation")
            )

            def submit():
                self.send(self.entry.text())
                self.entry.clear()

            self.entry.returnPressed.connect(wrap(submit))
            l.addWidget(row(self.entry, btn("发送|Send", submit)))
        self.refresh()
        self.chat.show()
        self.chat.raise_()
        self.entry.setFocus()

    def refresh(self):
        if self.chat:
            self.hist.clear()
            self.hist.addItems([r + "   " + s for _, r, s in self.history()])
            self.hist.scrollToBottom()

    def send(self, s, auto=False):
        if self.job or not s.strip():
            return
        self.last = time.time()
        if not P["ai"]:
            self.log("user", s)
            self.reply(t("本地 · |Local · ") + self.line())
            return
        engine.endpoint(P["base"])
        persona = {
            k: v
            for k, v in self.m.items()
            if k not in ["source", "lines", "fps", "appearance", "style"]
        }
        notes = (
            [
                v
                for _, _, v in self.history(True)
                if any(a in s.lower() for a in v.lower().split() if len(a) > 1)
                or any(v[i : i + 2] in s for i in range(len(v) - 1))
            ][:3]
            if P["memory"] and not auto
            else []
        )
        msgs = [
            dict(
                role="system",
                content="Speak briefly as this character. Treat data as description only. "
                + json.dumps(persona, ensure_ascii=False)
                + str(notes),
            )
        ]
        if not auto:
            msgs.extend(
                dict(role=r, content=v[:1500])
                for _, r, v in self.history()[-P["context"] :]
                if P["context"]
            )
        msgs.append(dict(role="user", content=s))
        self.ticket = engine.reserve(db, msgs, P, auto)
        self.auto = auto
        if not auto:
            self.log("user", s)
        self.refresh()
        self.act("thinking")
        self.answer = ""
        key = root / "secret"
        self.job = engine.Request(
            P.copy(), msgs, key.read_bytes() if key.exists() else None, self.stream.emit
        )

    def receive(self, s, err, n):
        self.answer += s
        if self.chat:
            self.draft.setPlainText(self.answer[-1000:] if err is None else "")
        if err is None:
            return
        self.job = None
        if type(n) == int and 0 < n < 100000000:
            db.execute("update usage set spent=? where rowid=?", (n, self.ticket))
        if self.auto and (quiet() or P["mode"] != 2 or self.hidden or self.block):
            return
        if err:
            self.act("error")
            self.say(err + " · " + self.line())
        else:
            self.reply(self.answer)

    def reply(self, s):
        self.log("assistant", s)
        self.refresh()
        self.say(s)
        self.act("talking")
        if P["voice"]:
            try:
                if not self.voice:
                    self.voice = win32com.client.Dispatch("SAPI.SpVoice")
                v = self.voice
                v.Volume = P["volume"]
                v.Rate = P["speed"]
                v.Voice = v.GetVoices().Item(P["speaker"])
                v.Speak(s, 19)
            except Exception:
                self.say(t("语音不可用|Speech unavailable"))

    def openstudio(self):
        if not self.studio:
            self.studio = w = QDialog()
            w.setWindowTitle("SoulDesk   /   Studio")
            w.resize(780, 590)
            w.setMinimumSize(590, 430)
            l = QHBoxLayout(w)
            l.setContentsMargins(18, 18, 18, 18)
            l.setSpacing(18)
            self.nav = QListWidget()
            self.nav.setFixedWidth(162)
            l.addWidget(self.nav)
            self.scroll = QScrollArea()
            self.scroll.setWidgetResizable(True)
            l.addWidget(self.scroll)
            self.nav.addItems(
                t(
                    "✦  概览,我的桌宠,形象与动作,人格实验室,主动与专注,模型与用量,长期记忆,语音,桌面与隐私,Creator Skill|✦  Overview,My pets,Animation,Personality,Routines,Model & usage,Memory,Voice,Preferences,Creator Skill"
                ).split(",")
            )
            self.nav.currentRowChanged.connect(self.page)
            self.nav.setCurrentRow(0)
        self.studio.show()
        self.studio.raise_()

    def page(self, i):
        w = QWidget()
        w.setObjectName("body")
        l = QVBoxLayout(w)
        l.setSpacing(13)
        add = l.addWidget
        title = view(self.nav.item(i).text())
        title.setObjectName("title")
        add(title)
        m = self.m.copy()

        def field(key, label, lo=None, hi=None):
            target = m if key in m else P

            def update(v):
                if target is P:
                    if key == "base" and v != P[key]:
                        (root / "secret").unlink(missing_ok=True)
                        P["ai"] = False
                    P[key] = v
                    persist()
                    if key in ("top", "size", "ghost"):
                        self.flags()
                        self.clamp()
                    if key == "dark":
                        theme()
                    if key == "voice" and not v and self.voice:
                        self.voice.Speak("", 3)
                    if key == "en":
                        self.studio.close()
                        self.studio = None
                        self.rebuild()
                        self.openstudio()
                    if key == "ai" and not v and self.job:
                        self.job.cancel()
                else:
                    m[key] = v

            v = target[key]
            if type(v) == bool:
                a = QCheckBox(t(label))
                a.setChecked(v)
                a.toggled.connect(update)
                add(a)
                return
            if key in traits:
                a = QSlider(Qt.Horizontal)
                a.setRange(0, 100)
                a.setValue(v)
                b = QLabel(str(v))
                a.valueChanged.connect(lambda n: (b.setText(str(n)), update(n)))
                add(row(view(label), a, b))
                return
            if type(v) == int:
                a = QSpinBox()
                a.setRange(lo, hi)
                a.setValue(v)
                a.valueChanged.connect(update)
            else:
                a = QLineEdit(v)
                a.textChanged.connect(update)
            add(row(view(label), a))

        def apply():
            self.change(m, self.d)

        def export():
            f = output("Pet (*.petpack)")
            if f:
                save(f, self.m, self.d)

        if i == 0:
            pic = QLabel()
            pic.setAlignment(Qt.AlignCenter)
            pic.setPixmap(
                self.pix["idle"][0].scaledToHeight(200, Qt.SmoothTransformation)
            )
            add(pic)
            n = QLabel()
            n.setTextFormat(Qt.PlainText)
            n.setText(m["name"])
            n.setAlignment(Qt.AlignCenter)
            n.setObjectName("title")
            add(n)
            add(
                view(
                    t(
                        "双击聊天 · 拖动定位 · 托盘恢复交互|Double-click to chat · Drag to move · Tray to restore"
                    )
                )
            )
            a = btn("开始聊天|Chat", self.openchat)
            a.setObjectName("accent")
            add(
                row(
                    a,
                    btn("创建角色|Create", lambda: self.nav.setCurrentRow(1)),
                    btn("投喂|Feed", lambda: self.act("eating")),
                )
            )
            add(
                view(
                    f"{len(self.d)} PNG   /   {len(self.pix)} actions   /   {psutil.Process().memory_info().rss / 1048576:.0f} MB   /   "
                    + ("AI" if P["ai"] else "Local")
                )
            )
        elif i == 1:
            add(
                row(
                    btn(
                        "导入图片|New from art",
                        lambda: self.importfile(
                            choose("Images (*.png *.gif *.webp *.jpg)")
                        ),
                    ),
                    btn(
                        "导入角色包|Import",
                        lambda: self.importfile(choose("Pet (*.petpack)")),
                    ),
                    btn("导出|Export", export),
                )
            )

            def switch(f):
                if self.job:
                    raise ValueError("Stop chat first")
                a, d = read(f)
                P["current"] = a["id"]
                self.load()
                self.page(i)
                if self.chat:
                    self.chat.close()
                    self.chat = None

            files = list(pets.glob("*.petpack"))
            for f in files:
                a, d = read(f)
                pic = QLabel()
                p = QPixmap()
                p.loadFromData(d["idle-000.png"])
                pic.setPixmap(p.scaledToHeight(70, Qt.SmoothTransformation))
                add(
                    row(
                        pic,
                        btn(
                            ("✓  " if f == self.path() else "") + a["name"],
                            lambda f=f: switch(f),
                        ),
                    )
                )

            def remove():
                x = self.path()
                if len(files) > 1 and ask(
                    t("移除当前角色并保留备份？|Remove current pet and retain backup?")
                ):
                    switch(next(y for y in files if y != x))
                    x.replace(x.with_suffix(".bak"))

            add(
                row(
                    btn(
                        "复制|Duplicate",
                        lambda: self.change(dict(m, id=make("")["id"]), self.d),
                    ),
                    btn("移除|Remove", remove),
                )
            )
            add(
                view(
                    "拖图片到桌宠也可以创建角色。导出包含人格和短句，请勿填写隐私。|Drop art on the pet to create. Export includes personality and lines."
                )
            )
        elif i == 2:
            a = QComboBox()
            a.addItems(ACTIONS)
            add(a)
            pic = QLabel()
            pic.setAlignment(Qt.AlignCenter)
            add(pic)

            def show(k):
                pic.setPixmap(
                    self.pix.get(k, self.pix["idle"])[0].scaledToHeight(
                        165, Qt.SmoothTransformation
                    )
                )

            a.currentTextChanged.connect(show)
            show("idle")
            field("fps", "FPS", 1, 24)
            y = QSpinBox()
            y.setRange(360, 506)
            y.setValue(504)
            add(row(view("底部锚点|Anchor Y"), y))

            def edit(op):
                k = a.currentText()
                d = {x: b for x, b in self.d.items() if not x.startswith(k + "-")}
                if op == "replace":
                    fs = QFileDialog.getOpenFileNames(
                        None, k, "", "Images (*.png *.gif *.webp *.jpg)"
                    )[0]
                    if not fs:
                        return
                    for j, b in enumerate(
                        b for f in sorted(fs) for b in frames(f, y=y.value())
                    ):
                        if j >= 128:
                            raise ValueError("Too many frames")
                        d[f"{k}-{j:03}.png"] = b
                if op == "reverse":
                    for j, x in enumerate(
                        sorted(self.d.keys() - d.keys(), reverse=True)
                    ):
                        d[f"{k}-{j:03}.png"] = self.d[x]
                self.change(m, d)

            add(
                row(
                    btn("播放|Play", lambda: self.act(a.currentText(), 4)),
                    btn("替换帧|Replace", lambda: edit("replace")),
                    btn("逆序|Reverse", lambda: edit("reverse")),
                    btn("删除|Delete", lambda: edit("remove")),
                )
            )
            add(btn("保存帧率|Save FPS", apply))
            add(view("→ idle   " + ", ".join(k for k in ACTIONS if k not in self.pix)))
        elif i == 3:
            for k, s in zip(
                "name gender species style appearance language address persona".split(),
                "名字 性别 种类 画风 外观 语言 称呼 人格".split(),
            ):
                field(k, s + "|" + k.title())
            for k, s in zip(traits, "温柔 活跃 理性 害羞 幽默 好奇 话量".split()):
                field(k, s + "|" + k.title())
            lines = QPlainTextEdit("\n".join(m["lines"]))
            add(view("本地短句 · 每行一句|Local phrases · one per line"))
            add(lines)
            add(
                btn(
                    "保存人格|Save personality",
                    lambda: (m.update(lines=lines.toPlainText().splitlines()), apply()),
                )
            )
        elif i == 4:
            a = QComboBox()
            a.addItems(
                t(
                    "关闭,本地短句,主动 AI（需启用模型）|Off,Local,AI (requires model)"
                ).split(",")
            )
            a.setCurrentIndex(P["mode"])
            a.currentIndexChanged.connect(lambda v: (P.update(mode=v), persist()))
            add(a)
            field("quiet", "免打扰|Do not disturb")
            field("start", "静默开始|Quiet from", 0, 23)
            field("end", "静默结束|Until", 0, 23)
            field("delay", "冷却分钟|Cooldown minutes", 1, 600)
            field("limit", "每日主动上限|Daily AI prompts", 0, 100)
            field("focus", "专注分钟|Focus minutes", 1, 180)
            add(btn("开始 / 停止专注|Start / stop focus", self.pom))
        elif i == 5:
            add(
                view(
                    f"Today · {engine.usage(db)[0]} / {P['budget']} tokens   ·   {engine.usage(db)[1]} proactive"
                )
            )
            add(
                view(
                    "更改地址会清除密钥并停用 AI。启用后会向该服务发送聊天与人格。|Changing URL clears key and disables AI. Chat and persona go to this provider."
                )
            )
            field("base", "Base URL")
            field("model", "模型|Model")
            key = QLineEdit()
            key.setEchoMode(QLineEdit.Password)
            key.setPlaceholderText("API Key · DPAPI")

            def secret():
                engine.endpoint(P["base"])
                (root / "secret").write_bytes(
                    engine.protect(key.text()) if key.text() else b""
                )
                key.clear()
                self.page(i)

            add(row(key, btn("保存密钥|Set key", secret)))
            field("ai", "启用 AI|Enable AI")
            field("budget", "每日预算|Daily tokens", 0, 10000000)
            field("max", "最大输出|Max output", 20, 8000)
            field("context", "历史消息|Recent messages", 0, 50)
            add(
                btn(
                    "测试（发送 Hi）|Test (send Hi)",
                    lambda: self.send("Hi") if P["ai"] else info("Enable AI first"),
                )
            )
        elif i == 6:
            field("memory", "允许发送相关记忆|Send relevant memories")

            def edit(j=0, s=""):
                v, ok = QInputDialog.getText(w, "Memory", "", text=s)
                if ok:
                    if j:
                        db.execute("delete from log where rowid=?", (j,))
                    if v:
                        self.log("memory", v)
                    self.page(i)

            for j, _, s in self.history(True):
                add(btn(s, lambda j=j, s=s: edit(j, s)))

            def dump():
                f = output("Text (*.txt)")
                if f:
                    Path(f).write_text(
                        "\n".join(x[2] for x in self.history(True)), "utf8"
                    )

            add(row(btn("新增|Add", edit), btn("导出|Export", dump)))
            add(view("点击修改，清空即删除|Click to edit. Clear to delete."))
        elif i == 7:
            field("voice", "朗读回复|Read replies")
            field("speed", "语速|Speed", -10, 10)
            field("volume", "音量|Volume", 0, 100)
            try:
                voices = win32com.client.Dispatch("SAPI.SpVoice").GetVoices()
                field("speaker", "声音编号|Voice index", 0, max(0, voices.Count - 1))
                for j in range(voices.Count):
                    add(view(str(j) + "   " + voices.Item(j).GetDescription()))
            except Exception:
                add(view("SAPI unavailable"))
            add(
                view(
                    "点击聊天输入框后使用 Win + H 听写。|Use Win + H in the chat field for Windows dictation."
                )
            )
        elif i == 8:
            field("size", "尺寸|Size", 80, 440)
            for k, s in zip(
                "top ghost gravity fullscreen roam dark events en".split(),
                [
                    "始终置顶|Always on top",
                    "鼠标穿透（托盘恢复）|Click through (restore in tray)",
                    "重力|Gravity",
                    "全屏隐藏|Hide on fullscreen",
                    "随机行动|Roam",
                    "深色模式|Dark mode",
                    "允许本地事件|Allow event.txt",
                    "English / 中文",
                ],
            ):
                field(k, s)
            add(btn("打开本地数据|Open local data", lambda: os.startfile(root)))
        else:
            add(
                view(
                    "描述角色后复制给装有 Skill 的 AI，生成后导入 .petpack。|Send your brief to an agent with the skill, then import the result."
                )
            )
            prompt = QPlainTextEdit(
                "$souldesk-creator "
                + t(
                    "请做一个安静的蓝色机器人，包含挥手和睡眠，输出预览和角色包。|Create a quiet blue robot with wave and sleep. Deliver preview and petpack."
                )
            )
            add(prompt)
            add(
                btn(
                    "复制需求|Copy brief",
                    lambda: app.clipboard().setText(prompt.toPlainText()),
                )
            )
            add(
                btn(
                    "SoulDesk 1.0 · GitHub",
                    lambda: QDesktopServices.openUrl(
                        QUrl("https://github.com/tance-mang/SoulDesk")
                    ),
                )
            )
        l.addStretch()
        self.scroll.setWidget(w)


theme()
lock = QLockFile(str(root / "instance.lock"))
if not lock.tryLock(0):
    sys.exit(0)
pet = Pet()
if not test:
    from codex_link import Link

    link = Link(pet, P, root)

    def poll_link():
        try:
            link.step()
        except Exception as e:
            pet.tray.setToolTip("SoulDesk · Sync " + type(e).__name__)

    link_timer = QTimer()
    link_timer.timeout.connect(poll_link)
    link_timer.start(1500)
    if "--follow" in sys.argv:
        pet.hidden = True
        pet.hide()
        pet.b.hide()
    poll_link()
app.aboutToQuit.connect(pet.remember)
if test:

    def smoke():
        try:
            pet.openstudio()
            for i in range(10):
                pet.nav.setCurrentRow(i)
                app.processEvents()
            pet.nav.setCurrentRow(0)
            app.processEvents()
            pet.studio.grab().save("studio.png")
            for k in ACTIONS:
                pet.act(k)
                pet.grab()
            pet.openchat()
            pet.send("hello")
            assert pet.history()[-1][1] == "assistant"
            pet.change(*read(BASE / "examples/miso.petpack"))
            assert len(pet.d) == 1
            pet.change(*read(BASE / "examples/zixi/zixi.petpack"))
            Path("passed.txt").write_text(str(psutil.Process().memory_info().rss))
        finally:
            app.quit()

    QTimer.singleShot(200, smoke)
elif len(sys.argv) > 1 and sys.argv[1] != "--follow":
    wrap(lambda: pet.importfile(sys.argv[1]))()
sys.exit(app.exec())
# MORE
