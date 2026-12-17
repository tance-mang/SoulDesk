import { useEffect, useState, ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Home,
  PawPrint,
  ImagePlus,
  Clapperboard,
  Heart,
  MessageCircle,
  Brain,
  Timer,
  Settings2,
  Mic,
  Stars,
  Shield,
  SlidersHorizontal,
  Info,
  ChevronRight,
  Plus,
  ArrowDownToLine,
  Moon,
  Coffee,
  BookOpen,
  Sun,
  Send,
  Play,
  Undo2,
  Trash2,
} from "lucide-react";
import {
  local,
  prefs,
  pet,
  save,
  control,
  open,
  line,
  Pack,
  Pref,
  traits,
  png,
  cn,
  acts,
  download,
  create,
  images,
  b64,
  blob64,
  error,
  speak,
} from "./core";
import { Sprite } from "./Pet";
const icons = [
  Home,
  PawPrint,
  ImagePlus,
  Clapperboard,
  Heart,
  MessageCircle,
  Brain,
  Timer,
  Settings2,
  Mic,
  Stars,
  Shield,
  SlidersHorizontal,
  Info,
];
const zh =
  "概览 我的桌宠 形象工坊 动作编辑器 人格实验室 聊天与历史 记忆中心 主动与专注 模型与用量 语音 Creator 隐私安全 桌面设置 关于".split(
    " ",
  );
const en =
  "Overview,Pets,Create,Animation,Personality,Chat history,Memory,Routines,Model & usage,Speech,Creator Skill,Privacy,Desktop,About".split(
    ",",
  );
export function Studio({
  p,
  pack,
  flags,
}: {
  p: Pref;
  pack: Pack;
  flags: Pref;
}) {
  const [page, go] = useState(0),
    [draft, edit] = useState(pack),
    [list, items] = useState<Pref[]>([]),
    [rows, history] = useState<Pref[]>([]),
    [usage, stats] = useState([0, 0]),
    [key, secret] = useState(""),
    [action, pick] = useState("wave"),
    [anchor, align] = useState(504),
    [memory, note] = useState(""),
    [source, art] = useState<Pack | null>(null),
    [tip, notice] = useState(""),
    [busy, loading] = useState(false),
    [prompt, brief] = useState(""),
    [voices, voiceList] = useState<SpeechSynthesisVoice[]>([]),
    [fields, setFields] = useState<Pref>({}),
    [hasKey, keyState] = useState(flags.key);
  const t = (z: string, e: string) => (p.en ? e : z),
    names = p.en ? en : zh,
    m = draft.manifest,
    id = pack.manifest.id,
    frames = draft.frames;
  const patch = (v: Pref) => edit({ ...draft, manifest: { ...m, ...v } });
  const change = (key: string, v: any) => prefs({ [key]: v });
  const reload = () => {
    local("list").then(items);
    local("usage").then(stats);
    if (page === 5 || page === 6)
      local(page === 5 ? "log" : "memory").then(history);
  };
  useEffect(() => {
    edit(pack);
  }, [pack]);
  useEffect(() => {
    reload();
    notice("");
    document.querySelector("main")?.scrollTo(0, 0);
    if (page === 8) {
      local("flags").then((f) => keyState(f.key));
      setFields({ model: p.model, base: p.base });
    }
  }, [page, id]);
  useEffect(() => {
    const update = () =>
      voiceList(speechSynthesis.getVoices().filter((v) => v.localService));
    update();
    speechSynthesis.addEventListener("voiceschanged", update);
    return () => speechSynthesis.removeEventListener("voiceschanged", update);
  }, []);
  async function run(fn: () => Promise<any>) {
    if (busy) return;
    loading(true);
    notice("");
    try {
      await fn();
    } catch (e) {
      error(e);
    } finally {
      loading(false);
    }
  }
  const status = (s = t("已保存", "Saved")) => {
    notice(s);
    setTimeout(() => notice(""), 3500);
  };
  const usePack = async (v: Pack) => {
    await save(v);
    if (v.manifest.id !== id) await change("current", v.manifest.id);
    edit(v);
    art(null);
    reload();
    status(t("校验通过 · 已应用", "Validated and applied"));
  };
  const apply = (
    <button
      className="primary"
      disabled={busy}
      onClick={() => run(() => usePack(draft))}
    >
      {t("保存并应用", "Save & apply")}
    </button>
  );
  const toggle = (k: string, label: string) => (
    <label className="switch" key={k}>
      {label}
      <input
        type="checkbox"
        checked={!!p[k]}
        onChange={(e) => change(k, e.target.checked)}
      />
    </label>
  );
  const number = (
    k: string,
    label: string,
    min: number,
    max: number,
    step = 1,
  ) => (
    <label key={k}>
      {label}
      <input
        type="number"
        defaultValue={p[k]}
        min={min}
        max={max}
        step={step}
        onBlur={(e) => {
          const x = Math.min(max, Math.max(min, Number(e.target.value)));
          e.target.value = String(x);
          change(k, x);
        }}
      />
    </label>
  );
  const buttons = (arr: [string, string][], k: string) => (
    <div className="row">
      {arr.map(([label, x]) => (
        <button
          className={p[k] === Number(x) ? "selected" : ""}
          key={x}
          onClick={() => change(k, Number(x))}
        >
          {label}
        </button>
      ))}
    </div>
  );
  const frameKeys = Object.keys(frames)
    .filter((k) => k.startsWith(action + "-"))
    .sort();
  const replace = (a: string, seq: string[]) => {
    const next = { ...frames };
    for (const k of Object.keys(next))
      if (k.startsWith(a + "-")) delete next[k];
    seq.forEach(
      (v, i) => (next[a + "-" + String(i).padStart(3, "0") + ".png"] = v),
    );
    edit({ ...draft, frames: next });
  };
  async function load(files: File[], mode: string) {
    if (!files.length) return;
    if (mode === "new") {
      let f = files[0];
      if (f.size > 50000000) throw Error("File too large");
      const v = f.name.endsWith(".petpack")
        ? await invoke<Pack>("validate", { data: await b64(f) })
        : create(f.name.split(".")[0].slice(0, 48), await images(f, anchor));
      art(v);
      go(2);
      return;
    }
    const seq: string[] = [];
    for (const file of files.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    )) {
      seq.push(...(await images(file, anchor)));
      if (seq.length > 128) throw Error("Too many frames");
    }
    if (mode === "skin") replace("idle", seq);
    else
      replace(
        action,
        mode === "append" ? [...frameKeys.map((k) => frames[k]), ...seq] : seq,
      );
  }
  const upload = (label: string, mode = "new") => (
    <label className="upload">
      {label}
      <input
        type="file"
        accept={
          "image/png,image/webp,image/jpeg,image/gif" +
          (mode === "new" ? ",.petpack" : "")
        }
        multiple={mode !== "new"}
        onChange={(e) => {
          const fs = Array.from(e.target.files || []);
          e.target.value = "";
          run(() => load(fs, mode));
        }}
      />
    </label>
  );
  const exists = source && list.some((x) => x.id === source.manifest.id);
  const duplicate = (v: Pack) =>
    usePack({
      ...v,
      manifest: { ...v.manifest, id: create("", []).manifest.id },
    });
  const slot = (label: string, content: ReactNode) => (
    <section>
      <h3>{label}</h3>
      {content}
    </section>
  );
  const moves = ["wave", "reading", "eating", "sleep", "happy"];
  const actionName = (a: string) => (p.en ? a : cn[acts.indexOf(a)]);
  const tab = (i: number) => {
    go(i);
    if (i === 3) pick("idle");
  };
  const [demo, play] = useState("idle");
  const [layers, layer] = useState<
    { url: string; x: number; y: number; size: number }[]
  >([]);
  async function flatten() {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    for (const l of layers) {
      const im = new Image();
      im.src = l.url;
      await im.decode();
      c.getContext("2d")!.drawImage(
        im,
        l.x,
        l.y,
        l.size,
        (l.size * im.height) / im.width,
      );
    }
    const f = await new Promise<File>((r) =>
      c.toBlob((b) => r(new File([b!], "layer.png", { type: "image/png" }))),
    );
    replace(action, [
      ...frameKeys.map((k) => frames[k]),
      ...(await images(f, anchor)),
    ]);
    go(3);
  }
  const pages = [
    <>
      <div className="hero">
        <div>
          <small>✦　SOULDESK　 /　{p.ai ? "AI" : "LOCAL"}</small>
          <h1>{pack.manifest.name}</h1>
          <p>{pack.manifest.persona || line(pack.manifest)}</p>
          <div className="row">
            <button className="primary" onClick={() => open("chat")}>
              <MessageCircle />
              {t("开始聊天", "Start chat")}
            </button>
            <button onClick={() => go(4)}>
              {t("调整人格", "Personality")}
              <ChevronRight />
            </button>
          </div>
        </div>
        <div className="orbit">
          <Sprite pack={pack} action={demo} size={200} />
        </div>
      </div>
      <h3>{t("和我互动", "Interact")}</h3>
      <div className="moves">
        {moves.map((a) => (
          <button
            key={a}
            onClick={() => {
              play(a);
              control(a);
              setTimeout(() => play("idle"), 3000);
            }}
          >
            <img
              src={png(
                pack.frames[a + "-000.png"] || pack.frames["idle-000.png"],
              )}
            />
            {actionName(a)}
          </button>
        ))}
      </div>
      <div className="grid">
        {slot(
          t("专注陪伴", "Focus"),
          <>
            <p>
              {p.focus} min · {t("结束时提醒你伸展", "Stretch reminder")}
            </p>
            <button onClick={() => control("focus")}>
              <Timer />
              {t("开始 / 停止", "Start / stop")}
            </button>
          </>,
        )}
        {slot(
          t("任务联动", "Task sync"),
          <>
            {toggle("codex_link", "Codex")}
            <p>{t("本机事件 · 无模型消耗", "Local events · no tokens")}</p>
          </>,
        )}
      </div>
    </>,
    <>
      <div className="row">
        <button className="primary" onClick={() => go(2)}>
          <Plus />
          {t("创建角色", "Create")}
        </button>
        {upload(t("导入角色包", "Import"))}
        <button
          onClick={() =>
            run(async () =>
              download(id + ".petpack", blob64(await save(pack, true))),
            )
          }
        >
          <ArrowDownToLine />
          {t("导出备份", "Export")}
        </button>
      </div>
      {list.map((a) => (
        <section className="row" key={a.id}>
          <div className="grow">
            <strong>{a.name}</strong>
            <p>{a.source}</p>
          </div>
          <button
            disabled={a.id === id}
            onClick={() => change("current", a.id)}
          >
            {a.id === id ? t("使用中", "Active") : t("切换", "Switch")}
          </button>
          <button onClick={() => run(async () => duplicate(await pet(a.id)))}>
            {t("复制", "Copy")}
          </button>
          {a.id !== id && (
            <button
              onClick={() => {
                if (confirm(t("移除并保留备份？", "Remove and retain backup?")))
                  local("remove", a.id).then(reload);
              }}
            >
              <Trash2 />
            </button>
          )}
        </section>
      ))}
    </>,
    <>
      <div
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          run(() => load([...e.dataTransfer.files], "new"));
        }}
      >
        <ImagePlus size={38} />
        <h3>{t("拖入立绘，创建新伙伴", "Drop art here")}</h3>
        <p>PNG · GIF · WebP · JPG · .petpack</p>
        <div className="row">
          {upload(t("选择文件", "Choose file"))}
          <button onClick={() => go(10)}>{t("文字创作", "Text brief")}</button>
        </div>
      </div>
      {source && (
        <section>
          <div className="row">
            <Sprite pack={source} action="idle" size={148} />
            <div className="grow">
              <input
                value={source.manifest.name}
                onChange={(e) =>
                  art({
                    ...source,
                    manifest: { ...source.manifest, name: e.target.value },
                  })
                }
              />
              <p>{source.manifest.source}</p>
              <p>
                {Object.keys(source.frames).length} PNG ·{" "}
                {t("无需权限", "No permissions")}
              </p>
            </div>
          </div>
          <div className="row">
            <button
              className="primary"
              onClick={() => run(() => usePack(source))}
            >
              {exists
                ? t("覆盖并备份", "Replace & back up")
                : t("校验并导入", "Validate & import")}
            </button>
            {exists && (
              <button onClick={() => run(() => duplicate(source))}>
                {t("作为副本", "As copy")}
              </button>
            )}
            <button onClick={() => art(null)}>{t("取消", "Cancel")}</button>
          </div>
        </section>
      )}
      {slot(
        t("更换当前外观 · 保留身份和记录", "Replace idle art · keep history"),
        <>
          <Sprite pack={draft} action="idle" size={160} />
          <div className="row">
            {upload(t("新立绘", "Replace idle"), "skin")}
            {apply}
          </div>
        </>,
      )}
      {slot(
        t("图层合成 · 按导入顺序叠加", "Layer compositing"),
        <>
          <div className="layers">
            {layers.map((l, i) => (
              <img
                key={i}
                src={l.url}
                style={{ left: l.x / 2, top: l.y / 2, width: l.size / 2 }}
              />
            ))}
          </div>
          {layers.map((l, i) => (
            <div className="row" key={i}>
              {(["x", "y", "size"] as const).map((k) => (
                <label key={k}>
                  {k}
                  <input
                    type="number"
                    value={l[k]}
                    onChange={(e) =>
                      layer(
                        layers.map((v, j) =>
                          i === j ? { ...l, [k]: Number(e.target.value) } : v,
                        ),
                      )
                    }
                  />
                </label>
              ))}
              <button onClick={() => layer(layers.filter((_, j) => j !== i))}>
                <Trash2 />
              </button>
            </div>
          ))}
          <input
            type="file"
            accept="image/png,image/webp"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f)
                layer([
                  ...layers,
                  { url: png(await b64(f)), x: 0, y: 0, size: 512 },
                ]);
            }}
          />
          <button disabled={!layers.length} onClick={() => run(flatten)}>
            {t("合并并追加到", "Flatten into")} {actionName(action)}
          </button>
        </>,
      )}
    </>,
    <>
      <section className="row">
        <Sprite pack={draft} action={action} size={190} />
        <div className="grow">
          <select value={action} onChange={(e) => pick(e.target.value)}>
            {acts.map((a) => (
              <option key={a} value={a}>
                {actionName(a)} · {a}
              </option>
            ))}
          </select>
          <label>
            FPS
            <input
              type="range"
              min="1"
              max="24"
              value={m.fps}
              onChange={(e) => patch({ fps: +e.target.value })}
            />
            {m.fps}
          </label>
          <label>
            {t("导入锚点", "Anchor")}
            <input
              type="number"
              min="350"
              max="506"
              value={anchor}
              onChange={(e) => align(+e.target.value)}
            />
          </label>
        </div>
      </section>
      <div className="row">
        {upload(t("替换", "Replace"), "replace")}
        {upload(t("追加", "Add"), "append")}
        <button
          onClick={() =>
            replace(
              action,
              frameKeys.reverse().map((k) => frames[k]),
            )
          }
        >
          {t("逆序", "Reverse")}
        </button>
        {apply}
      </div>
      <div className="strip">
        {frameKeys.map((k, i) => (
          <div key={k}>
            <img src={png(frames[k])} />
            <button
              disabled={!i}
              onClick={() => {
                const a = frameKeys.map((k) => frames[k]);
                [a[i], a[i - 1]] = [a[i - 1], a[i]];
                replace(action, a);
              }}
            >
              ←
            </button>
            <button
              disabled={action === "idle" && frameKeys.length === 1}
              onClick={() =>
                replace(
                  action,
                  frameKeys.filter((x) => x !== k).map((x) => frames[x]),
                )
              }
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <p>
        {t("以下动作使用待机回退", "Fallback to idle")} ·{" "}
        {acts
          .filter((a) => !frames[a + "-000.png"])
          .map(actionName)
          .join(" / ") || "—"}
      </p>
    </>,
    <>
      <section>
        <div className="row">
          {["温柔", "理性", "活泼", "清冷", "幽默", "默认"].map((v, i) => (
            <button
              key={v}
              onClick={() =>
                patch(
                  Object.fromEntries(
                    traits.map((k, j) => [
                      k,
                      [
                        [95, 40, 55, 45, 60, 60, 60],
                        [60, 45, 99, 30, 40, 80, 30],
                        [80, 95, 65, 10, 80, 80, 90],
                        [35, 30, 85, 50, 20, 50, 15],
                        [75, 75, 55, 25, 95, 65, 70],
                        [50, 50, 50, 50, 50, 50, 50],
                      ][i][j],
                    ]),
                  ),
                )
              }
            >
              {p.en
                ? ["Gentle", "Logical", "Lively", "Cool", "Funny", "Default"][i]
                : v}
            </button>
          ))}
        </div>
        {traits.map((k, i) => (
          <label key={k}>
            {p.en
              ? k
              : ["温柔", "活跃", "理性", "害羞", "幽默", "好奇", "话量"][i]}
            <input
              type="range"
              value={m[k]}
              onChange={(e) => patch({ [k]: +e.target.value })}
            />
            {m[k]}
          </label>
        ))}
      </section>
      <section>
        {[
          "name",
          "gender",
          "species",
          "style",
          "appearance",
          "language",
          "address",
          "persona",
          "source",
        ].map((k, i) => (
          <label key={k}>
            {p.en
              ? k
              : [
                  "名字",
                  "性别",
                  "种类",
                  "画风",
                  "外观",
                  "语言",
                  "称呼",
                  "人格与背景",
                  "素材来源",
                ][i]}
            <input
              value={m[k]}
              onChange={(e) => patch({ [k]: e.target.value })}
            />
          </label>
        ))}
        <p>{t("本地短句，每行一句", "Local phrases, one per line")}</p>
        <textarea
          value={m.lines.join("\n")}
          onChange={(e) => patch({ lines: e.target.value.split("\n") })}
        />
      </section>
      <div className="sticky row">
        {apply}
        <button onClick={() => edit(pack)}>
          <Undo2 />
          {t("还原", "Undo")}
        </button>
        <button onClick={() => control("talking", line(m))}>
          {t("试听短句", "Preview")}
        </button>
      </div>
    </>,
    ...[5, 6].map((i) => (
      <>
        {i === 6 ? (
          <section>
            {toggle(
              "memory",
              t("允许模型使用相关记忆", "Send relevant memories"),
            )}
            <div className="row">
              <input
                className="grow"
                value={memory}
                onChange={(e) => note(e.target.value)}
              />
              <button
                disabled={!memory.trim()}
                onClick={() =>
                  local("remember", memory).then(() => {
                    note("");
                    reload();
                  })
                }
              >
                {t("记住", "Add")}
              </button>
            </div>
          </section>
        ) : (
          <button className="primary" onClick={() => open("chat")}>
            {t("打开聊天", "Chat")}
          </button>
        )}
        <button
          onClick={() =>
            download(
              id + "-" + i + ".json",
              new Blob([JSON.stringify(rows, null, 2)]),
            )
          }
        >
          {t("导出", "Export")}
        </button>
        {rows.map((x) => (
          <section key={x.id}>
            <small>{x.role}</small>
            {i === 6 ? (
              <textarea
                defaultValue={x.content}
                onBlur={(e) =>
                  local("edit", [x.id, e.target.value]).then(reload)
                }
              />
            ) : (
              <p>{x.content}</p>
            )}
            <button onClick={() => local("delete", x.id).then(reload)}>
              <Trash2 />
            </button>
          </section>
        ))}
      </>
    )),
    <>
      <section>
        {buttons(
          [
            [t("关闭", "Off"), "0"],
            [t("本地短句", "Local"), "1"],
            [t("主动 AI", "AI"), "2"],
          ],
          "mode",
        )}
        {toggle("quiet", t("免打扰", "Quiet"))}
        {number("start", t("静默开始", "Quiet from"), 0, 23)}
        {number("end", t("静默结束", "Until"), 0, 23)}
        {number("delay", t("冷却分钟", "Cooldown min"), 1, 600)}
        {number("limit", t("每日主动上限", "Daily requests"), 0, 100)}
      </section>
      <section>
        {number("focus", t("专注分钟", "Focus minutes"), 1, 180)}
        <button onClick={() => control("focus")}>
          {t("开始 / 停止", "Start / stop")}
        </button>
      </section>
    </>,
    <>
      <section>
        <h2>
          {usage[0]} / {p.budget} tokens
        </h2>
        <progress value={usage[0]} max={p.budget || 1} />
        <p>
          {t("今日主动调用", "Proactive requests")} · {usage[1]} / {p.limit}
        </p>
        {number("budget", t("每日预算", "Daily budget"), 0, 10000000)}
        {number("context", t("最近消息", "Recent messages"), 0, 50)}
        {number("max", t("最大输出", "Max output"), 20, 8000)}
      </section>
      <section>
        <p>
          {t(
            "兼容流式 Chat Completions。更改地址会清除密钥并关闭 AI。",
            "Streaming Chat Completions. URL changes clear the key and disable AI.",
          )}
        </p>
        {["base", "model"].map((k) => (
          <label key={k}>
            {k === "base" ? "Base URL" : "Model"}
            <input
              value={fields[k] ?? ""}
              onChange={(e) => setFields({ ...fields, [k]: e.target.value })}
            />
          </label>
        ))}
        <label>
          API Key
          <input
            type="password"
            value={key}
            placeholder={hasKey ? "••••••••" : "Optional"}
            onChange={(e) => secret(e.target.value)}
          />
        </label>
        <div className="row">
          <button
            onClick={() =>
              run(async () => {
                await prefs(fields);
                if (key) await local("secret", key);
                secret("");
                keyState((await local("flags")).key);
                status();
              })
            }
          >
            {t("保存连接", "Save connection")}
          </button>
          <button
            onClick={() => local("secret", "").then(() => keyState(false))}
          >
            {t("清除密钥", "Clear key")}
          </button>
        </div>
        {toggle(
          "ai",
          t(
            "启用 AI · 发送人格与聊天至已保存地址",
            "Enable AI · send persona and messages",
          ),
        )}
        <button
          disabled={!p.ai || busy}
          onClick={() =>
            run(async () => {
              status(await invoke("ask", { text: "Hi", auto: false }));
              reload();
            })
          }
        >
          {t("测试已保存连接（发送 Hi）", "Test saved connection (Hi)")}
        </button>
      </section>
    </>,
    <section>
      {toggle("voice", t("朗读回复", "Speak replies"))}
      <select
        value={p.voiceName || ""}
        onChange={(e) => change("voiceName", e.target.value)}
      >
        <option value="">{t("系统默认", "Default")}</option>
        {voices.map((v) => (
          <option key={v.voiceURI}>{v.name}</option>
        ))}
      </select>
      {number("speed", t("语速", "Rate"), -10, 10)}
      {number("volume", t("音量", "Volume"), 0, 100)}
      {number("pitch", t("音调", "Pitch"), 0.5, 2, 0.1)}
      <button disabled={!p.voice} onClick={() => speak(line(m), p)}>
        {t("试听", "Preview")}
      </button>
      <p>Windows · Win + H</p>
    </section>,
    <section>
      <h3>SoulDesk Creator</h3>
      <p>
        {t(
          "描述外观、性格与动作，复制给已安装 Skill 的 AI。生成后在形象工坊导入。",
          "Copy the brief to an agent with Creator installed, then import the resulting pack.",
        )}
      </p>
      <textarea
        value={prompt}
        placeholder={t(
          "戴围巾的蓝色小狐狸，喜欢看书……",
          "A blue fox who loves books…",
        )}
        onChange={(e) => brief(e.target.value)}
      />
      <button
        className="primary"
        onClick={() =>
          navigator.clipboard
            .writeText("$souldesk-creator " + prompt + " · .petpack + preview")
            .then(() => status(t("已复制", "Copied")))
        }
      >
        {t("复制创作指令", "Copy brief")}
      </button>
    </section>,
    <section>
      {toggle("codex_link", t("同步 Codex 任务", "Codex sync"))}
      {toggle("events", t("允许本地 event.txt", "Allow local event.txt"))}
      <p>
        {t(
          "仅在开启时读取本地事件头和窗口位置。对话与记忆保存在本地 SQLite。API Key 使用 Windows DPAPI。导出角色包包含公开人格及短句。",
          "Local sync reads event headers and window geometry. SQLite stores chats and memories. DPAPI protects keys. Pack exports contain personality and phrases.",
        )}
      </p>
      <button onClick={() => local("folder")}>
        {t("打开数据目录", "Open data folder")}
      </button>
    </section>,
    <section>
      {number("size", t("角色尺寸", "Pet size"), 80, 440)}
      {["top", "ghost", "gravity", "roam", "fullscreen", "dark", "en"].map(
        (k, i) =>
          toggle(
            k,
            p.en
              ? [
                  "Always on top",
                  "Click through · restore in tray",
                  "Gravity",
                  "Roam",
                  "Hide on fullscreen",
                  "Dark mode",
                  "English",
                ][i]
              : [
                  "始终置顶",
                  "鼠标穿透 · 托盘可恢复",
                  "重力",
                  "自由走动",
                  "全屏隐藏",
                  "深色模式",
                  "English",
                ][i],
          ),
      )}
    </section>,
    <section>
      <h2>SoulDesk · 栖灵</h2>
      <p>1.0.0 Beta 5 · Windows x64</p>
      <p>Tauri 2 · Rust · React · TypeScript · Canvas 2D · SQLite</p>
      <p>github.com/tance-mang/SoulDesk</p>
    </section>,
  ];
  return (
    <div className="shell">
      <nav>
        <div className="brand">
          <Stars /> SoulDesk
        </div>
        {names.map((v, i) => {
          const Icon = icons[i];
          return (
            <button
              className={page === i ? "selected" : ""}
              key={i}
              onClick={() => tab(i)}
            >
              <Icon />
              {v}
            </button>
          );
        })}
      </nav>
      <main>
        <header>
          <h2>{names[page]}</h2>
          <span className="grow" />
          <button onClick={() => change("dark", !p.dark)}>
            {p.dark ? <Sun /> : <Moon />}
          </button>
          <button onClick={() => open("chat")}>
            <MessageCircle />
          </button>
        </header>
        {pages[page]}
        {(tip || busy) && (
          <div className="notice">{busy ? t("处理中…", "Working…") : tip}</div>
        )}
      </main>
    </div>
  );
}
