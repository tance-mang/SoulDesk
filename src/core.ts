import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState, useRef } from "react";
export const win = getCurrentWindow();
export type Pref = Record<string, any>;
export type Pack = { manifest: Pref; frames: Record<string, string> };
export const acts =
  "idle blink walk run sit sleep wake wave drag fall land happy sad angry shy surprised thinking talking reading typing eating stretch celebration error offline".split(
    " ",
  );
export const traits = "gentle active logic shy humor curious talk".split(" ");
export const cn =
  "待机 眨眼 走路 奔跑 坐下 睡觉 醒来 挥手 拖动 下落 着地 开心 难过 生气 害羞 惊讶 思考 说话 阅读 工作 吃东西 伸懒腰 庆祝 疑惑 离线".split(
    " ",
  );
export const defaults: Pref = {
  size: 180,
  top: true,
  ghost: false,
  gravity: false,
  fullscreen: true,
  roam: true,
  dark: false,
  en: !navigator.language.startsWith("zh"),
  mode: 0,
  quiet: false,
  start: 23,
  end: 8,
  delay: 45,
  limit: 3,
  budget: 6000,
  max: 400,
  context: 6,
  base: "http://localhost:11434/v1",
  model: "llama3.2",
  ai: false,
  voice: false,
  speed: 0,
  volume: 80,
  pitch: 1,
  memory: false,
  events: false,
  codex_link: false,
  focus: 25,
};
export const local = (op: string, arg: any = null) =>
  invoke<any>("local", { op, arg });
export const prefs = (patch: Pref = {}) => invoke<Pref>("settings", { patch });
export const open = (label: string) => invoke("open", { label });
export const pet = (id: string) => invoke<Pack>("pet", { id });
export const save = (pack: Pack, exp = false) =>
  invoke<string>("save", { pack, export: exp });
export const control = (a: string, s = "") =>
  emitTo("main", "control", s ? { a, s } : a);
export const png = (s: string) => "data:image/png;base64," + s;
export const error = (e: any) =>
  window.dispatchEvent(new CustomEvent("issue", { detail: String(e) }));
export function useEvent(name: string, fn: (p: any) => void) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    let active = true;
    const h = listen(name, (e) => {
      if (active) latest.current(e.payload);
    });
    return () => {
      active = false;
      h.then((f) => f());
    };
  }, [name]);
}
export function useProfile(initial: Pref, first: Pack) {
  const [p, set] = useState(initial),
    [pack, update] = useState(first);
  useEvent("prefs", (v) => {
    set((old) => ({ ...old, ...v }));
    if (v.current) pet(v.current).then(update).catch(error);
  });
  useEvent("changed", (v) => {
    if (v === p.current) pet(v).then(update).catch(error);
  });
  return { p, pack };
}
export function download(file: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const blob64 = (b: string) =>
  new Blob([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))]);
export const b64 = (file: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1]);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
export function line(m: Pref) {
  let i =
    m.logic >= 75
      ? m.lines.length - 1
      : Math.floor(Math.random() * m.lines.length);
  return m.lines[i] as string;
}
export function speak(s: string, p: Pref) {
  speechSynthesis.cancel();
  if (!p.voice) return;
  const u = new SpeechSynthesisUtterance(s);
  const voices = speechSynthesis.getVoices().filter((v) => v.localService);
  u.voice =
    voices.find((v) => v.name === p.voiceName) ??
    voices.find((v) => v.lang.startsWith(p.en ? "en" : "zh")) ??
    voices[0];
  if (!u.voice) return;
  u.rate = Math.pow(2, p.speed / 10);
  u.volume = p.volume / 100;
  u.pitch = p.pitch;
  u.onboundary = () => void control("talking");
  speechSynthesis.speak(u);
}
export function quiet(p: Pref) {
  const h = new Date().getHours();
  return (
    p.quiet ||
    ((p.start < p.end
      ? h >= p.start && h < p.end
      : h >= p.start || h < p.end) &&
      p.start !== p.end)
  );
}
export async function normalize(file: Blob, anchor = 504) {
  const im = await createImageBitmap(file);
  if (im.width * im.height > 24000000) throw Error("Image too large");
  const c = document.createElement("canvas");
  c.width = im.width;
  c.height = im.height;
  const g = c.getContext("2d")!;
  g.drawImage(im, 0, 0);
  im.close();
  const { width: w, height: h } = c;
  const src = g.getImageData(0, 0, w, h),
    d = src.data;
  for (const start of [0, w - 1, w * (h - 1), w * h - 1]) {
    if (!d[start * 4 + 3]) continue;
    const [r, b, v] = d.slice(start * 4, start * 4 + 3);
    const stack = [start];
    while (stack.length) {
      let i = stack.pop()!,
        j = i * 4;
      if (
        !d[j + 3] ||
        Math.abs(d[j] - r) + Math.abs(d[j + 1] - b) + Math.abs(d[j + 2] - v) >
          42
      )
        continue;
      d[j + 3] = 0;
      if (i % w) stack.push(i - 1);
      if (i % w < w - 1) stack.push(i + 1);
      if (i >= w) stack.push(i - w);
      if (i < w * (h - 1)) stack.push(i + w);
    }
  }
  let x = w,
    y = h,
    X = 0,
    Y = 0;
  for (let i = 0; i < w * h; i++)
    if (d[i * 4 + 3] > 55) {
      x = Math.min(x, i % w);
      y = Math.min(y, Math.floor(i / w));
      X = Math.max(X, (i % w) + 1);
      Y = Math.max(Y, Math.floor(i / w) + 1);
    }
  if (X <= x || Y <= y) throw Error("Empty image / 图片为空");
  g.putImageData(src, 0, 0);
  const out = document.createElement("canvas");
  out.width = out.height = 512;
  const k = Math.min(480 / (X - x), (anchor - 8) / (Y - y)),
    a = Math.round((X - x) * k),
    b = Math.round((Y - y) * k);
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    c,
    x,
    y,
    X - x,
    Y - y,
    Math.floor((512 - a) / 2),
    anchor - b,
    a,
    b,
  );
  return out.toDataURL().split(",")[1];
}
export async function images(file: File, anchor = 504) {
  const Decoder = (window as any).ImageDecoder;
  if (!Decoder || !["image/gif", "image/webp"].includes(file.type))
    return [await normalize(file, anchor)];
  const dec = new Decoder({ data: await file.arrayBuffer(), type: file.type });
  try {
    await dec.tracks.ready;
    const n = dec.tracks.selectedTrack.frameCount;
    if (n > 128) throw Error("Too many frames");
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const { image } = await dec.decode({ frameIndex: i });
      const c = document.createElement("canvas");
      c.width = image.displayWidth;
      c.height = image.displayHeight;
      c.getContext("2d")!.drawImage(image, 0, 0);
      image.close();
      out.push(
        await normalize(
          await new Promise<Blob>((r) => c.toBlob((b) => r(b!))),
          anchor,
        ),
      );
    }
    return out;
  } finally {
    dec.close();
  }
}
export function create(name: string, frames: string[]): Pack {
  const id = "p" + crypto.randomUUID().replaceAll("-", "");
  return {
    manifest: {
      schemaVersion: 1,
      id,
      name,
      gender: "",
      species: "",
      style: "",
      appearance: "",
      persona: "",
      language: "auto",
      address: "",
      source: "Local artwork / rights unspecified",
      lines: ["你好呀！", "休息一下吧。"],
      fps: 5,
      ...Object.fromEntries(traits.map((t) => [t, 50])),
    },
    frames: Object.fromEntries(
      frames.map((f, i) => ["idle-" + String(i).padStart(3, "0") + ".png", f]),
    ),
  };
}
