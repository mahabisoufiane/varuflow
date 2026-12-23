/* A press throws cartons, papers and coins that fall and bounce on the bottom of the window. One canvas, gone when they are. */
const COLOURS = ["#ffc933", "#ff6a45", "#a3ecd0", "#cbbcff", "#ffc0d8", "#3a45f5"];
interface Piece { x: number; y: number; vx: number; vy: number; a: number; va: number; s: number; c: string; kind: number; age: number }

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let canvas: HTMLCanvasElement | null = null, pieces: Piece[] = [];

export function burst(x: number, y: number, count = 18) {
  if (calm()) return;
  for (let i = 0; i < count && pieces.length < 90; i++) pieces.push({ x, y, vx: (Math.random() - 0.5) * 900, vy: -350 - Math.random() * 750, a: Math.random() * 6, va: (Math.random() - 0.5) * 14, s: 12 + Math.random() * 17, c: COLOURS[i % COLOURS.length], kind: i % 5 === 3 ? 1 : i % 5 === 4 ? 2 : 0, age: 0 });
  if (canvas) return;
  const own = canvas = document.createElement("canvas"), ratio = Math.min(2, devicePixelRatio), pen = own.getContext("2d")!;
  own.className = "burst"; own.setAttribute("aria-hidden", "true"); own.popover = "manual";
  own.width = innerWidth * ratio; own.height = innerHeight * ratio;
  document.body.append(own); setTimeout(() => own.isConnected && own.showPopover?.()); // after a dialog that the same press opens, so that it is on top
  const floor = innerHeight; let last = performance.now();
  const tick = (now: number) => {
    const d = Math.min(0.033, (now - last) / 1000); last = now;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0); pen.clearRect(0, 0, innerWidth, floor);
    pieces = pieces.filter((p) => p.age < 1.9);
    for (const p of pieces) {
      p.age += d; p.vy += 2300 * d; p.x += p.vx * d; p.y += p.vy * d; p.a += p.va * d;
      if (p.y > floor - p.s / 2 && p.vy > 0) { p.y = floor - p.s / 2; p.vy *= -0.45; p.vx *= 0.7; p.va *= 0.5; }
      pen.save(); pen.translate(p.x, p.y); pen.rotate(p.a); pen.globalAlpha = Math.min(1, (1.9 - p.age) * 4); pen.fillStyle = p.c;
      const s = p.s;
      if (p.kind === 2) { pen.beginPath(); pen.arc(0, 0, s / 2.2, 0, 7); pen.fill(); pen.fillStyle = "#12153a55"; pen.fillRect(-1.5, -s / 5, 3, s / 2.5); }
      else if (p.kind === 1) { pen.fillStyle = "#fff"; pen.fillRect(-s / 2.6, -s / 2, s / 1.3, s); pen.fillStyle = "#3a45f5"; for (let k = 0; k < 3; k++) pen.fillRect(-s / 4, -s / 4 + k * (s / 5), s / 2, 2); }
      else { pen.fillRect(-s / 2, -s / 2.4, s, s / 1.2); pen.fillStyle = "#12153a30"; pen.fillRect(s / 5, -s / 2.4, s / 3.3, s / 1.2); pen.fillStyle = "#ffffffb0"; pen.fillRect(-s / 10, -s / 2.4, s / 5, s / 3); }
      pen.restore();
    }
    if (pieces.length) requestAnimationFrame(tick); else { own.remove(); canvas = null; }
  };
  requestAnimationFrame(tick);
}
