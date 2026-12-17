export const tasks: Record<string, string> = {
  busy: "typing",
  approval: "thinking",
  done: "celebration",
  failed: "sad",
  paused: "sit",
};
export type Lock = { link: string; releaseAt: number };
export function transition(r: Lock, state: string, now: number) {
  const prev = r.link;
  if (Object.hasOwn(tasks, state)) {
    r.link = state;
    r.releaseAt =
      now + (state === "busy" || state === "approval" ? 1150 : 2400);
  } else if (now >= r.releaseAt) r.link = "";
  return r.link !== prev;
}
export function reserved(r: Lock, now: number) {
  return r.link === "busy" || r.link === "approval" || now < r.releaseAt
    ? tasks[r.link]
    : undefined;
}
export function travel(run: boolean, elapsed: number, width: number) {
  const stride = width * (run ? 1.12 : 0.74);
  const duration = run ? 560 : 880;
  return { stride, pixels: (Math.min(65, elapsed) * stride) / duration };
}
