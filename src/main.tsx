import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { Send, Square, Copy, RotateCw, Trash2, Settings2 } from "lucide-react";
import { Pet } from "./Pet";
import { Studio } from "./Studio";
import {
  win,
  local,
  useEvent,
  useProfile,
  prefs,
  defaults,
  pet,
  open,
  save,
  control,
  line,
  Pack,
  Pref,
  error,
  create,
  images,
} from "./core";
import "./style.css";
function Chat({ p, pack }: { p: Pref; pack: Pack }) {
  const [rows, show] = useState<Pref[]>([]),
    [text, type] = useState(""),
    [pending, set] = useState(""),
    [busy, wait] = useState(false);
  const end = useRef<HTMLDivElement>(null),
    m = pack.manifest;
  const refresh = () => local("log").then(show);
  useEffect(() => {
    refresh();
  }, [m.id]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [rows, pending]);
  useEvent("delta", (s) => set((v) => v + s));
  useEvent("thinking", (v) => {
    wait(v);
    if (!v) {
      set("");
      refresh();
    }
  });
  const t = (z: string, e: string) => (p.en ? e : z);
  async function send(s: string) {
    if (!s.trim() || busy) return;
    type("");
    wait(true);
    try {
      let reply: string;
      if (p.ai) {
        show((v) => [...v, { role: "user", content: s, id: 0 }]);
        reply = await invoke<string>("ask", { text: s, auto: false });
      } else {
        reply = line(m);
        await local("offline", [s, reply]);
      }
      await control("talking", reply);
    } catch (e) {
      error(e);
      control("error", line(m));
    } finally {
      set("");
      wait(false);
      refresh();
    }
  }
  return (
    <div className="chat">
      <header>
        <strong>{m.name}</strong>
        <span className="badge">
          {p.ai ? p.model : t("本地短句", "Local phrases")}
        </span>
        <button onClick={() => open("studio")}>
          <Settings2 />
        </button>
      </header>
      <div className="thread">
        {!rows.length && (
          <div className="empty">
            {t("今天想聊点什么？", "What’s on your mind?")}
          </div>
        )}
        {rows.map((x) => (
          <div className={"msg " + x.role} key={x.id}>
            <div>{x.content}</div>
            <aside>
              <button
                title={t("复制", "Copy")}
                onClick={() => navigator.clipboard.writeText(x.content)}
              >
                <Copy />
              </button>
              {x.role === "user" && (
                <button
                  title={t("重新生成", "Retry")}
                  onClick={() => send(x.content)}
                >
                  <RotateCw />
                </button>
              )}
              <button
                title={t("删除", "Delete")}
                disabled={busy}
                onClick={() => local("delete", x.id).then(refresh)}
              >
                <Trash2 />
              </button>
            </aside>
          </div>
        ))}
        {busy && (
          <div className="msg">
            <div>{pending || "•••"}</div>
          </div>
        )}
        <div ref={end} />
      </div>
      <footer>
        <textarea
          value={text}
          onChange={(e) => type(e.target.value)}
          placeholder={t(
            "输入消息，Win + H 听写",
            "Message · Win + H to dictate",
          )}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              send(text);
            }
          }}
        />
        <button
          className="primary"
          onClick={() => (busy ? local("cancel") : send(text))}
        >
          {busy ? <Square /> : <Send />}
        </button>
      </footer>
    </div>
  );
}
function Root({
  initial,
  first,
  flags,
}: {
  initial: Pref;
  first: Pack;
  flags: Pref;
}) {
  const { p, pack } = useProfile(initial, first);
  const [issue, msg] = useState("");
  useEffect(() => {
    let timer = 0;
    const report = (e: any) => {
      msg(String(e.detail || e.reason || e.message));
      clearTimeout(timer);
      timer = window.setTimeout(() => msg(""), 5000);
    };
    window.addEventListener("issue", report);
    window.addEventListener("unhandledrejection", report);
    window.addEventListener("error", report);
    return () => {
      window.removeEventListener("issue", report);
      window.removeEventListener("unhandledrejection", report);
      window.removeEventListener("error", report);
    };
  }, []);
  useEffect(() => {
    document.body.className = win.label + (p.dark ? " dark" : "");
    document.documentElement.lang = p.en ? "en" : "zh";
  }, [p.dark, p.en]);
  useEffect(() => {
    if (flags.smoke)
      void smoke(first).catch((e) =>
        local("smoke", { stage: "fail", error: String(e) }),
      );
  }, []);
  return (
    <>
      {win.label === "main" ? (
        <Pet p={p} pack={pack} flags={flags} />
      ) : win.label === "chat" ? (
        <Chat p={p} pack={pack} />
      ) : (
        <Studio pack={pack} p={p} flags={flags} />
      )}
      {issue && (
        <div role="alert" onClick={() => msg("")}>
          {issue}
        </div>
      )}
    </>
  );
}
async function smoke(first: Pack) {
  const pause = (n: number) => new Promise((r) => setTimeout(r, n));
  await pause(900);
  if (win.label !== "main") {
    if (win.label === "studio") {
      const tabs = document.querySelectorAll<HTMLButtonElement>("nav button");
      if (tabs.length < 10) throw Error("Studio missing");
      for (const b of tabs) {
        b.click();
        await pause(160);
        if (!document.querySelector("main")) throw Error("Missing page");
      }
      await local("smoke", { stage: "studio", tabs: tabs.length });
    } else {
      const input = document.querySelector("textarea");
      if (!input)
        throw Error(
          "Chat missing " +
            win.label +
            " " +
            document.body.innerText.slice(0, 200),
        );
      await local("smoke", { stage: "chat", input: true });
    }
    return;
  }
  const canvas = document.querySelector("canvas")!;
  if (
    !canvas
      ?.getContext("2d")!
      .getImageData(0, 0, 512, 570)
      .data.some((x, i) => i % 4 === 3 && x > 80)
  )
    throw Error("Empty canvas");
  await local("smoke", {
    stage: "canvas",
    png: canvas.toDataURL().split(",")[1],
  });
  const raw = await save(first, true);
  const parsed = await invoke<Pack>("validate", { data: raw });
  if (Object.keys(parsed.frames).length !== 39) throw Error("Pack");
  const coverage: Record<string, number> = {};
  const waitFor = async (action: string) => {
    for (let n = 0; n < 120; n++) {
      if (canvas.dataset.action === action) return;
      await pause(50);
    }
    throw Error("Expected " + action + " got " + canvas.dataset.action);
  };
  await local("fixture", "session_configured");
  for (const gait of ["run", "walk"]) {
    await control(gait);
    await waitFor(gait);
    const frames = new Set<string>();
    for (let n = 0; n < 85; n++) {
      if (canvas.dataset.action === gait) frames.add(canvas.dataset.frame!);
      if (frames.size === 8) break;
      await pause(25);
    }
    coverage[gait] = frames.size;
    if (frames.size !== 8) throw Error(gait + " frames " + frames.size);
  }
  await local("fixture", "task_started");
  await waitFor("typing");
  const start = await win.outerPosition();
  for (let i = 0; i < 52; i++) {
    if (i === 10) await control("run");
    if (i === 24) await control("wave");
    await pause(100);
    if (canvas.dataset.action !== "typing")
      throw Error("Task interrupted by " + canvas.dataset.action);
  }
  const end = await win.outerPosition();
  if (start.x !== end.x || start.y !== end.y)
    throw Error("Moved while working");
  await local("fixture", "exec_approval_request");
  await waitFor("thinking");
  await local("fixture", "exec_command_begin");
  await waitFor("typing");
  await local("fixture", "task_complete");
  await waitFor("celebration");
  await waitFor("idle");
  await open("studio");
  await open("chat");
  for (let n = 0; n < 90; n++) {
    if (await local("ready")) break;
    await pause(500);
  }
  if (!(await local("ready"))) throw Error("Studio or chat timed out");
  const cat = await pet("miso");
  const id = first.manifest.id;
  const test = create(
    "Test",
    await images(
      new File(
        [
          Uint8Array.from(atob(cat.frames["idle-000.png"]), (c) =>
            c.charCodeAt(0),
          ),
        ],
        "cat.png",
        { type: "image/png" },
      ),
    ),
  );
  await save(test);
  await prefs({ current: test.manifest.id });
  await pause(450);
  await local("offline", ["test", "ok"]);
  if (!(await local("log")).length) throw Error("History");
  await prefs({ current: id });
  await pause(400);
  await local("remove", test.manifest.id);
  await local("smoke", {
    stage: "pass",
    coverage,
    taskLock: true,
    frames: Object.keys(parsed.frames).length,
    role: id,
    cat: cat.manifest.name,
  });
}
async function boot() {
  const p = { ...defaults, ...(await prefs()) },
    first = await pet(p.current),
    flags = await local("flags");
  createRoot(document.getElementById("root")!, {
    onUncaughtError(e, detail) {
      const message = String(e) + " " + detail.componentStack;
      document.body.textContent = message;
      if (flags.smoke)
        local("smoke", { stage: "fail", error: message, window: win.label });
    },
  }).render(<Root initial={p} first={first} flags={flags} />);
}
boot().catch((e) => {
  document.body.textContent = String(e);
  local("smoke", { stage: "fail", error: String(e) });
});
