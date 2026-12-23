/* A press throws the film's cartons and a few slips of paper that fall and bounce on the bottom of the window. One canvas, gone when they are. */
const KINDS = ["kraft0", "sun1", "white1", "kraft1", "sun0"];
let pictures: HTMLImageElement[] = [];
/** Called once the page is idle, so that the first press has them. */
export const fetchCartons = () => { if (!pictures.length) pictures = KINDS.map((k) => Object.assign(new Image(), { src: `/film/${k}.webp` })); };
interface Piece { x: number; y: number; vx: number; vy: number; a: number; va: number; s: number; kind: number; age: number }

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let canvas: HTMLCanvasElement | null = null, pieces: Piece[] = [];

export function burst(x: number, y: number, count = 18) {
  if (calm()) return;
  fetchCartons();
  for (let i = 0; i < count && pieces.length < 90; i++) pieces.push({ x, y, vx: (Math.random() - 0.5) * 900, vy: -350 - Math.random() * 750, a: Math.random() * 6, va: (Math.random() - 0.5) * 14, s: 26 + Math.random() * 30, kind: i % 6, age: 0 });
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
      const s = p.s, picture = pictures[p.kind];
      pen.save(); pen.translate(p.x, p.y); pen.rotate(p.a); pen.globalAlpha = Math.min(1, (1.9 - p.age) * 4);
      if (picture?.naturalWidth) pen.drawImage(picture, -s / 2, -s * 0.42, s, (s * picture.naturalHeight) / picture.naturalWidth);
      else if (p.kind === 5) { pen.fillStyle = "#fff"; pen.fillRect(-s / 4, -s / 3, s / 2, s / 1.5); pen.fillStyle = "#3a45f5"; for (let k = 0; k < 3; k++) pen.fillRect(-s / 6, -s / 5 + k * (s / 8), s / 3, 2); }
      pen.restore();
    }
    if (pieces.length) requestAnimationFrame(tick); else { own.remove(); canvas = null; }
  };
  requestAnimationFrame(tick);
}
