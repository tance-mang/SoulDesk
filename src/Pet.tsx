import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  availableMonitors,
  currentMonitor,
  PhysicalPosition,
  LogicalSize,
} from "@tauri-apps/api/window";
import {
  win,
  prefs,
  local,
  useEvent,
  open,
  quiet,
  line,
  png,
  speak,
  Pack,
  Pref,
} from "./core";
import { transition, reserved, travel } from "./motion";
export function Sprite({
  pack,
  action,
  size,
  flip = false,
  phase,
}: {
  pack: Pack;
  action: string;
  size: number;
  flip?: boolean;
  phase?: { current: number };
}) {
  const facing = useRef(flip);
  facing.current = flip;
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let disposed = false,
      timer = 0;
    const seq = (name: string) =>
      Object.keys(pack.frames)
        .filter((k) => k.startsWith(name + "-"))
        .sort();
    let keys = seq(action);
    if (!keys.length) keys = seq("idle");
    if (action === "talking" && keys.length === 1) keys.push("idle-000.png");
    const ims = keys.map((k) => {
      const i = new Image();
      i.src = png(pack.frames[k]);
      return i;
    });
    const c = canvas.current!,
      g = c.getContext("2d")!,
      start = performance.now();
    const render = () => {
      if (disposed) return;
      const t = (performance.now() - start) / 1000;
      const gait = action === "walk" || action === "run";
      const phaseIndex =
        gait && phase
          ? phase.current * ims.length
          : t *
            (gait
              ? Math.max(
                  pack.manifest.fps,
                  ims.length * (action === "run" ? 1000 / 560 : 1000 / 880),
                )
              : pack.manifest.fps);
      const frame = Math.floor(phaseIndex) % ims.length;
      const im = ims[frame];
      c.dataset.frame = String(frame);
      c.dataset.action = action;
      const hop = ["happy", "celebration", "wake"].includes(action)
        ? Math.abs(Math.sin(t * 6)) * 42
        : 0;
      const angle =
        (
          {
            drag: 0.16,
            wave: 0.07,

            eating: 0.04,
            shy: 0.03,
          } as Record<string, number>
        )[action] || 0;
      g.clearRect(0, 0, 512, 570);
      g.save();
      g.translate(256, 309 - hop);
      g.rotate(Math.sin(t * 6) * angle);
      g.scale(facing.current ? -1 : 1, 1);
      const h = gait ? 512 : 512 + 6 * Math.sin(t * 3);
      g.drawImage(im, -256, 256 - h, 512, h);
      g.restore();
      if (!document.hidden)
        timer = window.setTimeout(
          render,
          action === "sleep"
            ? 500
            : gait
              ? 32
              : angle || hop
                ? 45
                : Math.min(140, 1000 / pack.manifest.fps),
        );
    };
    const resume = () => {
      clearTimeout(timer);
      if (!document.hidden && ims.every((i) => i.complete)) render();
    };
    Promise.all(ims.map((i) => i.decode()))
      .then(render)
      .catch(console.error);
    document.addEventListener("visibilitychange", resume);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [action, pack, phase]);
  return (
    <canvas
      ref={canvas}
      width={512}
      height={570}
      style={{ width: size, height: (size * 570) / 512, display: "block" }}
    />
  );
}
export function Pet({ p, pack, flags }: { p: Pref; pack: Pack; flags: Pref }) {
  const [a, set] = useState("wave"),
    [bubble, say] = useState(""),
    [menu, toggle] = useState(false),
    [flip, face] = useState(false);
  const phase = useRef(0);
  const ref = useRef({
    releaseAt: 0,
    current: "wave",
    auto: false,
    until: Date.now() + 2000,
    last: Date.now(),
    next: Date.now(),
    bubble: 0,
    hidden: flags.follow as boolean,
    full: false,
    focus: 0,
    sleep: false,
    think: false,
    drag: false,
    link: "",
    tap: 0,
    dir: 1,
    fall: 0,
  });
  const r = ref.current,
    m = pack.manifest,
    t = (cn: string, en: string) => (p.en ? en : cn);
  const act = (s: string, ms = 2200) => {
    const owner = reserved(r, Date.now());
    if (
      owner &&
      !r.sleep &&
      !r.drag &&
      !["drag", "fall", "land", "sleep"].includes(s)
    )
      s = owner;
    if (s !== r.current) {
      phase.current = 0;
      r.current = s;
    }
    set(s);
    r.until = Date.now() + ms;
  };
  const show = (s: string) => {
    say(s);
    r.bubble = Date.now() + 5000;
  };
  const fit = async (snap = false, remember = false) => {
    const pos = await win.outerPosition(),
      sz = await win.outerSize(),
      mons = await availableMonitors();
    const w = (
      mons.find((mon) => {
        const { position: v, size: d } = mon;
        return (
          pos.x + sz.width / 2 >= v.x &&
          pos.x + sz.width / 2 < v.x + d.width &&
          pos.y + sz.height / 2 >= v.y &&
          pos.y + sz.height / 2 < v.y + d.height
        );
      }) ?? mons[0]
    ).workArea;
    const clamp = (x: number, l: number, h: number) =>
      x < l + (snap ? 16 : 0) ? l : x > h - (snap ? 16 : 0) ? h : x;
    const x = clamp(
        pos.x,
        w.position.x,
        w.position.x + w.size.width - sz.width,
      ),
      y = clamp(pos.y, w.position.y, w.position.y + w.size.height - sz.height);
    await win.setPosition(new PhysicalPosition(x, y));
    if (remember) await prefs({ nativeX: x, nativeY: y });
  };
  useEffect(() => {
    void (async () => {
      await win.setSize(
        new LogicalSize(
          Math.max(p.size + 16, 232),
          Math.max(270, p.size * 1.12 + 76),
        ),
      );
      const mon = await currentMonitor();
      if (!mon) return;
      const sz = await win.outerSize(),
        w = mon.workArea;
      await win.setPosition(
        new PhysicalPosition(
          p.nativeX ?? w.position.x + w.size.width - sz.width - 32,
          p.nativeY ?? w.position.y + w.size.height - sz.height - 20,
        ),
      );
      await fit();
      if (r.hidden) await win.hide();
    })();
  }, [p.size]);
  useEffect(() => {
    win.setAlwaysOnTop(p.top);
    win.setIgnoreCursorEvents(p.ghost);
  }, [p.top, p.ghost]);
  useEffect(() => {
    if (!p.voice) speechSynthesis.cancel();
  }, [p.voice]);
  const handle = (v: any) => {
    const k = typeof v === "string" ? v : v.a;
    toggle(false);
    if (k === "hide") {
      r.hidden = true;
      win.hide();
    } else if (k === "restore") {
      r.hidden = false;
      void prefs({ ghost: false });
      win.show();
      fit();
    } else if (k === "focus") {
      r.focus = r.focus ? 0 : Date.now() + p.focus * 60000;
      act(r.focus ? "reading" : "wave");
      show(r.focus ? t("专注开始", "Focus started") : t("已停止", "Stopped"));
    } else if (k === "sleep") {
      r.sleep = !r.sleep;
      act(r.sleep ? "sleep" : "wake");
    } else {
      act(k);
      if (v.s) {
        show(v.s);
        if (k === "talking") speak(v.s, p);
      }
    }
  };
  useEvent("control", handle);
  useEvent("thinking", (v) => {
    r.think = v;
    if (v) act("thinking");
  });
  useEffect(() => {
    let stop = false,
      timer = 0;
    const poll = async () => {
      try {
        const q = await local("poll");
        if (stop) return;
        const now = Date.now();
        const changed = transition(r, q.state, now);
        const owner = reserved(r, now);
        if (changed) {
          say("");
          if (owner && r.auto) void local("cancel");
          if (!r.drag && !r.sleep && r.current !== "fall")
            act(owner || "idle", owner ? 2400 : 1500);
        }
        if (q.open) r.hidden = false;
        if (q.full !== r.full || q.open) {
          r.full = q.full;
          if (q.full || r.hidden) await win.hide();
          else {
            await win.show();
            await fit();
            act("wave");
          }
        }
        if (r.bubble < now) say("");
        if (r.focus && now >= r.focus) {
          r.focus = 0;
          act("celebration");
          if (!owner) show(t("专注完成，起来活动吧！", "Time for a break!"));
        }
        if (r.hidden || r.full || r.sleep || r.drag || menu) return;
        const events: Record<string, string[]> = {
          busy: ["typing", "正在处理任务", "Working"],
          approval: ["thinking", "等待确认", "Waiting"],
          done: ["celebration", "本轮已结束", "Turn finished"],
          failed: ["sad", "任务出错", "Failed"],
          paused: ["sit", "已中断", "Interrupted"],
        };
        if (owner) {
          if (
            r.current !== owner &&
            r.current !== "fall" &&
            r.current !== "land"
          )
            act(owner);
          if (changed && !quiet(p))
            show(t(events[r.link][1], events[r.link][2]));
          return;
        }
        if (r.focus || r.think || r.auto) return;
        if (!quiet(p) && p.mode && m.talk && now - r.next >= p.delay * 60000) {
          r.next = now;
          if (Math.random() * 100 < m.talk) {
            if (p.mode === 2 && p.ai) {
              r.auto = true;
              void invoke<string>("ask", {
                text: t("简短问候一句", "Greet me briefly"),
                auto: true,
              })
                .catch(() => line(m))
                .then((text) => {
                  if (
                    !stop &&
                    !r.link &&
                    !r.hidden &&
                    !r.full &&
                    !r.sleep &&
                    !r.focus
                  )
                    show(text);
                })
                .finally(() => {
                  r.auto = false;
                });
            } else show(line(m));
          }
        }
      } finally {
        if (!stop)
          timer = window.setTimeout(
            poll,
            p.codex_link || p.events ? 450 : 1400,
          );
      }
    };
    timer = window.setTimeout(poll, 60);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [p, pack, menu]);
  useEffect(() => {
    let timer = 0,
      stop = false;
    let lastStep = performance.now(),
      remainder = 0;
    async function tick() {
      if (stop) return;
      const now = Date.now();
      if (!r.hidden && !r.full && !menu && !r.drag) {
        const owner = reserved(r, now);
        if (owner && !r.sleep && a !== "fall" && a !== "land") {
          if (a !== owner) act(owner);
          timer = window.setTimeout(tick, 120);
          return;
        }
        if (a === "fall" || a === "walk" || a === "run") {
          const mon = await currentMonitor(),
            pos = await win.outerPosition(),
            sz = await win.outerSize();
          if (
            mon &&
            !stop &&
            r.current === a &&
            !r.drag &&
            (a === "fall" || !reserved(r, Date.now()))
          ) {
            const w = mon.workArea;
            if (a === "fall") {
              const bottom = w.position.y + w.size.height - sz.height;
              r.fall += 3;
              pos.y = Math.min(bottom, pos.y + r.fall);
              if (pos.y === bottom) {
                act("land", 600);
                prefs({ nativeX: pos.x, nativeY: pos.y });
              }
            } else {
              const time = performance.now();
              const { stride, pixels } = travel(
                a === "run",
                time - lastStep,
                p.size * mon.scaleFactor,
              );
              lastStep = time;
              const dx = Math.floor(remainder + pixels);
              remainder += pixels - dx;
              const left = w.position.x,
                right = left + w.size.width - sz.width;
              if (pos.x + r.dir * dx < left || pos.x + r.dir * dx > right)
                r.dir *= -1;
              const x = Math.max(left, Math.min(right, pos.x + r.dir * dx));
              phase.current =
                (phase.current + Math.abs(x - pos.x) / stride) % 1;
              pos.x = x;
              face(r.dir < 0);
            }
            await win.setPosition(pos);
          }
        }
        if (stop || r.current !== a) return;
        if (now >= r.until && a !== "fall") {
          const idle = now - r.last;
          if (r.sleep) act("sleep", 30000);
          else if (r.think) act("thinking");
          else if (r.focus) act("reading", 5000);
          else if (idle > 600000) act("sleep", 30000);
          else if (p.roam && Math.random() * 300 < m.active)
            act(
              ["walk", m.active >= 70 ? "run" : "sit", "reading", "stretch"][
                Math.floor(Math.random() * 4)
              ],
              4300,
            );
          else if (idle > 120000) act("sit", 8000);
          else if (a === "idle") act("blink", 165);
          else act("idle", 3500 + Math.random() * 3000);
        }
      }
      if (!stop)
        timer = window.setTimeout(
          tick,
          r.hidden || r.full
            ? 900
            : ["walk", "run", "fall"].includes(a)
              ? 25
              : 150,
        );
    }
    timer = window.setTimeout(tick, 100);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [a, p, pack, menu]);
  const press = useRef<number[]>([]);
  return (
    <div
      className="pet"
      onContextMenu={(e) => {
        e.preventDefault();
        toggle(!menu);
      }}
      onDoubleClick={() => open("chat")}
      onPointerDown={(e) => {
        if (e.button === 0 && !menu) press.current = [e.screenX, e.screenY];
      }}
      onPointerMove={async (e) => {
        const [x, y] = press.current;
        if (
          !menu &&
          e.buttons === 1 &&
          Math.hypot(e.screenX - x, e.screenY - y) > 5 &&
          !r.drag
        ) {
          press.current = [];
          r.drag = true;
          r.last = Date.now();
          act("drag", 60000);
          try {
            await win.startDragging();
            await fit(true, true);
          } finally {
            r.drag = false;
            r.fall = 0;
            act(p.gravity ? "fall" : "land", 650);
          }
        }
      }}
      onPointerUp={(e) => {
        if (e.button !== 0 || !press.current.length) return;
        press.current = [];
        r.last = Date.now();
        if (r.sleep || a === "sleep") {
          r.sleep = false;
          act("wake");
          return;
        }
        act(
          r.last - r.tap < 850
            ? m.gentle > 50
              ? "shy"
              : "angry"
            : e.clientY < innerHeight * 0.7
              ? "happy"
              : "surprised",
        );
        r.tap = r.last;
        if (!r.link) show(line(m));
      }}
    >
      {!menu && bubble && <div className="bubble">{bubble}</div>}
      <Sprite
        action={a}
        phase={phase}
        size={p.size}
        pack={pack}
        flip={flip && ["walk", "run"].includes(a)}
      />
      {menu && (
        <div
          className="quick"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <strong>{m.name}</strong>
          <button
            onClick={() => {
              toggle(false);
              open("studio");
            }}
          >
            {t("栖灵工坊", "Studio")}
          </button>
          <button
            onClick={() => {
              toggle(false);
              open("chat");
            }}
          >
            {t("聊天", "Chat")}
          </button>
          <button onClick={() => handle("eating")}>{t("投喂", "Feed")}</button>
          <button onClick={() => handle("sleep")}>
            {t("睡眠 / 唤醒", "Sleep / wake")}
          </button>
          <button onClick={() => handle("focus")}>
            {t("专注 / 停止", "Focus / stop")}
          </button>
          <button
            onClick={() => {
              prefs({ codex_link: !p.codex_link });
              toggle(false);
            }}
          >
            {p.codex_link ? "✓ " : ""}
            {t("任务同步", "Sync")}
          </button>
          <button onClick={() => handle("hide")}>{t("隐藏", "Hide")}</button>
          <button onClick={() => local("quit")}>{t("退出", "Exit")}</button>
        </div>
      )}
    </div>
  );
}
