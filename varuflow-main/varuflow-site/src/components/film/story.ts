/* The film on the first page as plain arithmetic: frame(t) says where everything is at second t.
   No library and no state, so any moment can be drawn on the server, jumped to, or tested.
   Units: the floor is y = 0 and up is negative. */

export const LENGTH = 25;
/** Where each chapter starts, and the moment that shows it best when nothing may move. */
export const CHAPTERS = [
  { id: "pick", at: 0, still: 3.25 },
  { id: "pack", at: 3.4, still: 6.9 },
  { id: "drive", at: 7.8, still: 14 },
  { id: "deliver", at: 16.2, still: 19.1 },
  { id: "paid", at: 19.8, still: 22.5 },
] as const;

export type Attributes = Record<string, string | number>;
export type Frame = Record<string, Attributes>;
type Point = [number, number];

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const r = (x: number) => Math.round(x * 10) / 10;

/** Value at t from [time, value] pairs, easing between them. */
const keys = (t: number, list: [number, number][], ease = smooth) => {
  if (t <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) {
    const [t1, b] = list[i], [t0, a] = list[i - 1];
    if (t < t1) return mix(a, b, ease((t - t0) / (t1 - t0)));
  }
  return list[list.length - 1][1];
};
/** Walking: off quickly, a steady pace, a short stop. */
const pace = (x: number) => { const e = 0.12, v = 1 / (1 - e); return x < e ? (v * x * x) / (2 * e) : x > 1 - e ? 1 - (v * (1 - x) ** 2) / (2 * e) : v * (x - e / 2); };
/** A little past the mark and back, as a thing with weight. */
const settle = (x: number) => { const y = clamp(x); return 1 - Math.cos(y * Math.PI * 2.4) * (1 - y) ** 2.2; };
const near = (t: number, a: number, b: number, soft = 0.22) => smooth(clamp((t - a) / soft)) * smooth(clamp((b - t) / soft));

/* ── A person: two-bone arms and legs that reach for a point ── */
const bend = ([ax, ay]: Point, [bx, by]: Point, l1: number, l2: number, side: 1 | -1): { mid: Point; end: Point } => {
  const dx = bx - ax, dy = by - ay, d = Math.min(Math.hypot(dx, dy) || 0.01, l1 + l2 - 0.5), a = Math.atan2(dy, dx);
  const k = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))) * side;
  return { mid: [ax + Math.cos(a + k) * l1, ay + Math.sin(a + k) * l1], end: [ax + Math.cos(a) * d, ay + Math.sin(a) * d] };
};
const line = (...p: Point[]) => "M" + p.map(([x, y]) => `${r(x)} ${r(y)}`).join("L");

interface Pose { x: number; face: number; stride: number; near: Point; far: Point; lean?: number; nod?: number; breath?: number }
const CYCLE = 176;

function person(out: Frame, who: string, p: Pose) {
  const phase = (((p.x * Math.sign(p.face || 1)) / CYCLE) % 1 + 1) % 1, lean = p.lean ?? 0;
  const foot = (u: number): { at: Point; tilt: number } => {
    const reach = CYCLE / 4;
    if (u < 0.5) return { at: [mix(reach, -reach, u * 2) * p.stride, -9], tilt: u > 0.38 ? (u - 0.38) * 230 * p.stride : 0 };
    const k = (u - 0.5) * 2;
    return { at: [mix(-reach, reach, smooth(k)) * p.stride, -9 - Math.sin(k * Math.PI) * 25 * p.stride], tilt: mix(28, -16, k) * p.stride };
  };
  const bob = Math.abs(Math.sin(phase * Math.PI * 2)) * 6 * p.stride - 4 * p.stride + (p.breath ?? 0);
  const hip: Point = [0, -128 - bob], shoulder: Point = [lean, -214 - bob];
  const stand = (1 - p.stride) * 11;
  for (const [name, u, off] of [["near", phase, -stand], ["far", (phase + 0.5) % 1, stand]] as const) {
    const f = foot(u), leg = bend(hip, [f.at[0] + off, f.at[1] - 15], 61, 61, -1), [kx, ky] = leg.mid, [ex, ey] = leg.end;
    out[`${who}-${name}-leg`] = { d: line(hip, leg.mid, leg.end) };
    out[`${who}-${name}-band`] = { d: line([mix(kx, ex, 0.52), mix(ky, ey, 0.52)], [mix(kx, ex, 0.68), mix(ky, ey, 0.68)]) };
    out[`${who}-${name}-boot`] = { transform: `translate(${r(ex)} ${r(ey + 14)}) rotate(${r(f.tilt)})` };
  }
  for (const [name, hand] of [["near", p.near], ["far", p.far]] as const) {
    const arm = bend(shoulder, hand, 47, 47, 1);
    out[`${who}-${name}-arm`] = { d: line(shoulder, arm.mid, arm.end) };
    out[`${who}-${name}-hand`] = { transform: `translate(${r(arm.end[0])} ${r(arm.end[1])})` };
  }
  out[`${who}-body`] = { transform: `translate(0 ${r(-bob)}) rotate(${r(lean * 0.66)} 0 -128)` };
  out[`${who}-head`] = { transform: `translate(${r(lean)} ${r(-bob)}) rotate(${r(p.nod ?? 0)} 0 -222)` };
  const place = { transform: `translate(${r(p.x)} 0) scale(${r(p.face)} 1)` };
  out[`${who}-back`] = place; out[`${who}-front`] = place;
}
/** Arms that swing when the hands are free. */
const swing = (x: number, stride: number, side: 1 | -1): Point => { const a = Math.sin((x / CYCLE) * Math.PI * 2) * 0.62 * stride * side; return [Math.sin(a) * 84 + 7, -214 + Math.cos(a) * 84]; };
const blend = (a: Point, b: Point, k: number): Point => [mix(a[0], b[0], k), mix(a[1], b[1], k)];

/* ── Places ── */
const SHELF = { x: 508, y: -190 }, BENCH = { x: 884, y: -104 };
export const STEP = { x: 3716, y: -88 };
const VAN_START = 1452, VAN_STOP = 4066, BOX = 66;
export const FLAKES = Array.from({ length: 34 }, (_, i) => ({ x: (i * 397) % 1500, y: (i * 211) % 560, s: 1.6 + (i % 4) * 0.8, v: 38 + (i % 5) * 13 }));

export function frame(time: number): Frame {
  const t = Math.min(Math.max(time, 0), LENGTH), out: Frame = {};
  const breath = Math.sin(t * 2.2) * 1.4;

  /* The van: a gentle start, a long run, a soft stop. */
  const run = clamp((t - 11.9) / 4.7), van = mix(VAN_START, VAN_STOP, run * run * run * (run * (run * 6 - 15) + 10));
  const push = Math.sin(clamp((t - 10.3) / 0.9) * Math.PI) * 3 + (run > 0 && run < 1 ? Math.sin(van / 41) * 1.6 : 0) + Math.sin(clamp((t - 17.3) / 0.8) * Math.PI) * -3;
  const tilt = (run > 0 && run < 0.35 ? -1.3 : run > 0.68 && run < 1 ? 1.5 : 0) * Math.sin(clamp(run < 0.5 ? run / 0.35 : (run - 0.68) / 0.32) * Math.PI);
  out.van = { transform: `translate(${r(van)} 0)` };
  out["van-body"] = { transform: `translate(0 ${r(push)}) rotate(${r(tilt)} 215 -40)` };
  for (const w of ["wheel-a", "wheel-b"]) out[w] = { transform: `rotate(${r(((van - VAN_START) / 36) * 57.3 % 360)})` };
  const door = Math.min(keys(t, [[11, 1], [11.45, 0]]), 1) + keys(t, [[16.5, 0], [16.95, 1]]);
  out["van-door"] = { transform: `scale(${r(Math.max(0.05, door))} 1)` };
  out.puff = { opacity: r(near(t, 11.8, 13.4, 0.4) * 0.6), transform: `translate(${r(VAN_START - 20 - clamp((t - 11.8) / 1.6) * 90)} -34) scale(${r(0.5 + clamp((t - 11.8) / 1.6) * 1.8)})` };

  /* The one who picks and packs. */
  const wx = keys(t, [[0, 40], [1.9, 432], [3.4, 432], [5.2, 806], [7.8, 806], [10.1, 1368], [11.5, 1368], [12, 1352]], pace);
  const step = Math.max(near(t, 0, 1.9), near(t, 3.4, 5.2), near(t, 7.8, 10.1));
  /* The keeper of the shop comes out, takes the carton, turns and puts it down. */
  const kx = keys(t, [[16.1, 3856], [17.1, 3978], [18, 3978], [19.2, 3796]], pace), kf = keys(t, [[17.85, 1], [18.1, -1], [20.2, -1], [20.45, 1]]);
  const kstep = Math.max(near(t, 16.1, 17.1), near(t, 18, 19.2));

  /* The carton: shelf, arms, bench, arms, van, arms, step. */
  const carryBob = Math.abs(Math.sin((wx / CYCLE) * Math.PI * 2)) * 5 * step;
  const inArms: Point = [wx + 66, -146 - carryBob], inHers: Point = [kx + 66 * kf, -146 - Math.abs(Math.sin((kx / CYCLE) * Math.PI * 2)) * 5 * kstep];
  const shelf: Point = [SHELF.x, SHELF.y], bench: Point = [BENCH.x, BENCH.y], load: Point = [van + 92, -80 + push], put: Point = [STEP.x, STEP.y];
  let box: Point;
  if (t < 2.45) box = shelf;
  else if (t < 3.3) box = blend(shelf, inArms, smooth((t - 2.45) / 0.85));
  else if (t < 5.2) box = inArms;
  else if (t < 5.8) box = blend(inArms, bench, smooth((t - 5.2) / 0.6));
  else if (t < 7.25) box = bench;
  else if (t < 7.8) box = blend(bench, inArms, smooth((t - 7.25) / 0.55));
  else if (t < 10.1) box = inArms;
  else if (t < 10.9) box = blend(inArms, load, smooth((t - 10.1) / 0.8));
  else if (t < 17.2) box = load;
  else if (t < 17.85) box = blend(load, inHers, smooth((t - 17.2) / 0.65));
  else if (t < 19.2) box = inHers;
  else if (t < 19.75) box = blend(inHers, put, smooth((t - 19.2) / 0.55));
  else box = put;
  out.carton = { transform: `translate(${r(box[0])} ${r(box[1])})`, opacity: t > 11.4 && t < 16.6 ? 0 : 1 };

  const thud = (a: number, k = 0.3) => (t < a || t > a + k ? 0 : Math.sin(((t - a) / k) * Math.PI) * (1 - (t - a) / k));
  const flat = 0.3 * (thud(5.8) + thud(19.75) + 0.6 * thud(6.62, 0.2)) - 0.16 * (thud(2.5, 0.4) + thud(7.3, 0.4));
  out["carton-shape"] = { transform: `translate(0 33) scale(${1 + Math.round(flat * 60) / 100} ${1 - Math.round(flat * 100) / 100}) translate(0 -33)` };

  /* The cat of the house: watches, jumps on to the van, rides along, and ends up on the coffee. */
  const roof: Point = [van + 128, -246 + push], home: Point = [1216, -6], perch: Point = [STEP.x + 4, STEP.y - 33];
  const j1 = clamp((t - 11.15) / 0.62), j2 = clamp((t - 19.95) / 0.6);
  const leap = (a: Point, b: Point, k: number, h: number): Point => [mix(a[0], b[0], k), mix(a[1], b[1], k) - Math.sin(k * Math.PI) * h];
  const cat = j2 > 0 ? leap(roof, perch, j2, 60) : leap(home, roof, smooth(j1), 70), air = (j1 > 0 && j1 < 1) || (j2 > 0 && j2 < 1);
  const crouch = near(t, 10.8, 11.15, 0.15) * 0.22 + 0.25 * (thud(11.77) + thud(20.55)) + near(t, 19.6, 19.95, 0.15) * 0.2;
  out.cat = { transform: `translate(${r(cat[0])} ${r(cat[1])}) scale(${t > 19.3 && t < 24.9 ? -1 : 1} 1)` };
  out["cat-body"] = { transform: `rotate(${air ? r(mix(-24, 22, j2 > 0 ? j2 : j1)) : 0} 0 -20) scale(${1 + crouch * 0.6} ${1 - crouch})` };
  const wag = Math.sin(t * (air ? 14 : 3.4)) * 13, wind = run > 0 && run < 1 ? Math.sin(run * Math.PI) : 0;
  out.tail = { d: `M-19 -6C${r(-44 - wind * 10)} ${r(-2 - wind * 16)} ${r(-46 + wag - wind * 14)} ${r(-34 + wind * 8)} ${r(-34 + wag * 1.3 - wind * 34)} ${r(-52 + wind * 26)}` };
  out["cat-head"] = { transform: `rotate(${r(keys(t, [[0, 0], [2, -10], [4, -10], [5.4, 0], [9, 0], [10, 14], [11, 0], [21, 0], [21.5, -14]]) + Math.sin(t * 1.3) * 2)} 8 -44)` };
  out.blink = { transform: `translate(0 -52) scale(1 ${t % 3.1 > 2.98 ? 0.1 : 1})` };

  /* Hands hold it by the bottom corner and the side. */
  const grip = (x: number, f: number, dx: number, dy: number): Point => [(box[0] - x) * Math.sign(f) + dx, box[1] + dy];
  const hold = keys(t, [[1.8, 0], [2.35, 1], [5.8, 1], [6.1, 0], [6.85, 0], [7.15, 1], [10.75, 1], [11, 0]]);
  const pat = near(t, 6.45, 6.95, 0.15), shut = near(t, 11, 11.55, 0.16), wave = near(t, 12.05, 14.6, 0.35);
  let nearHand = blend(swing(wx, step, 1), grip(wx, 1, -BOX / 2 + 12, BOX / 2 - 6), hold), farHand = blend(swing(wx, step, -1), grip(wx, 1, 4, -BOX / 2 + 14), hold);
  nearHand = blend(nearHand, [BENCH.x - 806, BENCH.y - 20], pat);
  nearHand = blend(nearHand, [82, -168], shut);
  nearHand = blend(nearHand, [44 + Math.sin(t * 9) * 20, -296 + Math.abs(Math.cos(t * 9)) * 5], wave);
  person(out, "worker", { x: wx, face: 1, stride: step, near: nearHand, far: farHand, breath, nod: keys(t, [[1.6, 0], [2.1, -9], [3.2, 0], [5.3, 8], [7.3, 8], [7.8, 0], [12, 0], [12.4, -5]]),
    lean: keys(t, [[1.9, 2], [2.4, 7], [3.2, -3], [5.2, -3], [5.7, 10], [7.3, 8], [7.8, -4], [10.1, -4], [10.6, 13], [11, 2]]) + step * 3 });

  const kh = keys(t, [[16.9, 0], [17.2, 1], [19.75, 1], [20.05, 0]]), joy = near(t, 21.3, 24.2, 0.3);
  let kn = blend(swing(kx * Math.sign(kf), kstep, 1), grip(kx, kf, -BOX / 2 + 12, BOX / 2 - 6), kh);
  kn = blend(kn, [58, -284 + Math.sin(t * 7) * 5], joy);
  person(out, "keeper", { x: kx, face: Math.abs(kf) < 0.15 ? 0.15 : kf, stride: kstep, near: kn, far: blend(swing(kx * Math.sign(kf), kstep, -1), grip(kx, kf, 4, -BOX / 2 + 14), kh), breath,
    nod: keys(t, [[19, 0], [19.5, 9], [20.2, 0], [20.8, -12]]), lean: keys(t, [[16.9, 0], [17.3, 10], [17.9, -4], [19.2, -4], [19.6, 10], [20.1, 0]]) + kstep * 3 });

  for (const side of ["keeper-back", "keeper-front"]) out[side] = { ...out[side], opacity: r(clamp((t - 16) / 0.15)) };

  /* The stock figure drops as the carton leaves the shelf. */
  const count = keys(t, [[2.5, 0], [3.05, 1]]);
  out["count"] = { transform: `translate(0 ${r(-count * 44)})` };
  out["tag"] = { transform: `rotate(${r(Math.sin(clamp((t - 2.5) / 1.4) * Math.PI * 4) * 5 * (1 - clamp((t - 2.5) / 1.4)))})` };

  /* The delivery note is printed over the bench, drops, and is pressed on to the carton. */
  const print = clamp((t - 5.85) / 0.55), drop = clamp((t - 6.4) / 0.22), stuck = t >= 6.62;
  out.note = { transform: `translate(${BENCH.x} ${r(mix(-262, -262 + 42, print) + drop * drop * 84)}) rotate(${r(Math.sin(drop * Math.PI) * 7)})`, opacity: t > 5.8 && !stuck ? 1 : 0 };
  out["note-on"] = { opacity: stuck ? 1 : 0 };
  out.lamp = { opacity: t > 5.7 && t < 6.6 && Math.floor(t * 9) % 2 ? 1 : 0.25 };

  /* The invoice comes up out of the order, and is paid. */
  const up = clamp((t - 19.8) / 0.75), slam = clamp((t - 21.25) / 0.16), knock = clamp((t - 21.41) / 0.45), gone = clamp((t - 24.3) / 0.4);
  out.invoice = { opacity: up > 0.02 ? 1 : 0, transform: `translate(${r(mix(STEP.x, 3990, smooth(up)))} ${r(mix(-90, -262, settle(up)) + Math.sin(knock * Math.PI * 3) * (1 - knock) * 7)}) rotate(${r(mix(-26, 2.5, settle(up)))}) scale(${r(mix(0.12, 1, smooth(up)))})` };
  for (let i = 0; i < 5; i++) out[`row-${i}`] = { "stroke-dashoffset": r(100 - smooth(clamp((t - 20.35 - i * 0.11) / 0.3)) * 100) };
  out.stamp = { opacity: slam, transform: `translate(0 34) rotate(-9) scale(${Math.round(mix(2.3, 1, slam * slam) * 100) / 100})` };

  /* A winter day passes while the order is on its way: peach morning, pink afternoon, blue dusk with the lamps lit. */
  const dusk = keys(t, [[13, 0], [16.6, 1]]), noon = keys(t, [[4, 0], [12, 1]]);
  const ink = (a: number[], b: number[], k: number) => `rgb(${a.map((v, i) => Math.round(mix(v, b[i], k))).join(" ")})`;
  const day = (a: number[], b: number[], c: number[]) => ink(a.map((v, i) => mix(v, b[i], noon)), c, dusk);
  out["sky-top"] = { "stop-color": day([160, 180, 255], [148, 170, 255], [36, 34, 120]) };
  out["sky-low"] = { "stop-color": day([255, 214, 190], [255, 200, 216], [255, 122, 112]) };
  out["hill-far"] = { fill: day([190, 178, 244], [178, 172, 250], [92, 72, 178]) };
  out["hill-near"] = { fill: day([150, 146, 238], [138, 140, 244], [62, 54, 150]) };
  out.ground = { fill: day([240, 240, 255], [244, 243, 255], [176, 178, 246]) };
  out.night = { opacity: r(dusk * 0.46) };
  out.glow = { opacity: r(dusk) };
  out.beam = { opacity: r(dusk * 0.75) };
  out.sun = { transform: `translate(170 ${r(-270 + dusk * 200)})` };
  out.stars = { opacity: r(keys(t, [[15, 0], [17, 0.9]])) };

  /* The camera, and what lies further off and so moves less. */
  const ride = smooth(clamp((t - 11.9) / 1.3)) * (1 - smooth(clamp((t - 15.3) / 1.3)));
  const planned = keys(t, [[0, 330], [2, 470], [3.4, 480], [5.4, 850], [7.8, 860], [10.2, 1440], [11.9, 1520], [12, 1520], [16.4, 3880], [19.8, 3880], [20.6, 3900]]);
  const jolt = Math.sin(clamp((t - 21.41) / 0.35) * Math.PI * 4) * (1 - clamp((t - 21.41) / 0.35)) * 6;
  const cam = mix(planned, van + 225, ride);
  out.world = { transform: `translate(${r(-cam)} ${r(jolt)})` };
  out.hills = { transform: `translate(${r(-cam * 0.22)} 0)` };
  out.forest = { transform: `translate(${r(-cam * 0.55)} 0)` };
  FLAKES.forEach((f, i) => { const wrap = (v: number, n: number) => ((v % n) + n) % n;
    out[`flake-${i}`] = { cx: r(wrap(f.x - cam * 0.8 + Math.sin(t + i) * 12 - t * 14, 1500) - 750), cy: r(wrap(f.y + t * f.v, 560) - 560) }; });
  out.snow = { opacity: r(keys(t, [[12.1, 0], [13, 1]])) };

  /* From the end back to the start behind a coloured sheet. */
  out.sheet = { opacity: r(Math.max(gone, 1 - clamp(t / 0.35))) };
  return out;
}
