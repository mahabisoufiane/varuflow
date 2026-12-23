"use client";

/* What each module does, in a few seconds. Drawn finished; the movement (site.css, "Small moving pictures")
   starts when the picture is seen and again when it, or the line it stands on, is pointed at. */
import { useEffect, useRef, type CSSProperties } from "react";

const NAVY = "#171c4e", SUN = "#ffc933", INK = "#12153a", PAPER = "#ffffff", RED = "#e23a12", COBALT = "#3a45f5", CORAL = "#ff6a45", KRAFT = "#f3a77c", KRAFT2 = "#cbbcff", GREY = "#aab1dc";
const at = (s: number) => ({ "--at": s }) as CSSProperties;
const Box = ({ x, y, w = 38, h = 32, fill = KRAFT }: { x: number; y: number; w?: number; h?: number; fill?: string }) => (
  <><path d={`M${x} ${y - h}h${w}v${h}h-${w}z`} fill={fill} /><path d={`M${x + w / 2 - 4} ${y - h}h8v12h-8z`} fill={fill === SUN ? "#ffffffb3" : "#ffffff8c"} /></>
);
const line = (d: string, colour = GREY, width = 5) => <path d={d} stroke={colour} strokeWidth={width} fill="none" />;

const SCENES: Record<string, React.ReactNode> = {
  // A delivery lands on the shelf and the figure follows.
  inventory: <>
    <Box x={26} y={72} /><Box x={70} y={72} h={40} fill={KRAFT2} /><Box x={26} y={132} h={36} fill={KRAFT2} /><Box x={70} y={132} />
    <g className="s-drop" style={at(0.2)}><Box x={124} y={72} w={44} h={38} fill={SUN} /></g>
    <Box x={122} y={132} h={34} /><Box x={166} y={132} w={34} h={24} fill={KRAFT2} />
    <path d="M12 72h216v8H12zM12 132h216v8H12z" fill={CORAL} /><path d="M10 12h9v128h-9zM221 12h9v128h-9z" fill={NAVY} />
    <path d="M176 56h48v34h-48z" fill={PAPER} stroke={NAVY} strokeWidth="4" />
    <svg x="178" y="58" width="44" height="30"><g className="s-roll" style={at(0.65)}><text x="22" y="25" textAnchor="middle" fontSize="27" fill={NAVY} className="film-type">24</text><text x="22" y="-5" textAnchor="middle" fontSize="27" fill={RED} className="film-type">12</text></g></svg>
  </>,
  // The invoice leaves the printer with its lines, sum and payment reference.
  invoicing: <>
    <path d="M0 132h240v18H0z" fill="#f3a77c" />
    <svg x="60" y="34" width="120" height="104"><g className="s-out" style={at(0.1)}><path d="M8 -6h104v104H8z" fill={PAPER} />
      {line("M20 14h44", NAVY, 8)}{line("M20 32h80M20 44h62M20 56h80")}{line("M20 69h80", NAVY, 4)}<path d="M20 77h80v13h-80z" fill={SUN} />{line("M27 83.5h34", INK, 4)}</g></svg>
    <path d="M44 12h152v28H44z" fill={INK} /><path d="M56 36h128v6H56z" fill="#cbbcff" /><circle cx="180" cy="24" r="4" fill={SUN} />
  </>,
  // Money in over the line, money out under it, and what is overdue gets paid.
  finance: <>
    {[[24, 44], [62, 58], [100, 40], [138, 70], [176, 84]].map(([x, h], i) => <path key={x} className="s-rise" style={at(i * 0.12)} d={`M${x} ${96 - h}h26v${h}h-26z`} fill={i === 4 ? SUN : NAVY} />)}
    {[24, 62, 100, 138, 176].map((x, i) => <path key={x} className="s-rise" style={at(0.1 + i * 0.12)} d={`M${x} 98h26v${[26, 18, 34, 20, 16][i]}h-26z`} fill={i === 2 ? RED : "#cbbcff"} />)}
    {line("M10 97h220", INK, 4)}
    <path className="s-draw" style={at(0.8)} pathLength={1} d="M37 62L75 44L113 70L151 36L189 14" stroke={COBALT} strokeWidth="5" fill="none" strokeLinejoin="round" /><circle className="s-pop" style={at(1.8)} cx="189" cy="14" r="8" fill={COBALT} />
  </>,
  // Scan, and the receipt comes.
  pos: <>
    <path d="M0 126h240v24H0z" fill="#f3a77c" /><g className="s-in"><Box x={22} y={126} w={116} h={84} fill={SUN} /><path d="M32 64h96v46H32z" fill={PAPER} />
      {[38, 46, 50, 58, 66, 71, 80, 86, 94, 99, 107, 114, 119].map((x, i) => <rect key={x} x={x} y={70} width={[4, 2, 5, 3, 2, 5, 2, 4, 2, 5, 3, 2, 4][i]} height={34} fill={INK} />)}</g>
    <path className="s-beam" style={at(0.75)} d="M33 58h4v58h-4z" fill="#ff2d2d" />
    <svg x="164" y="10" width="56" height="90"><g className="s-out" style={at(1.8)}><path d="M3 0h50v84l-7 -6l-6 6l-6 -6l-6 6l-6 -6l-6 6l-6 -6l-7 6z" fill={PAPER} />{line("M11 14h34", NAVY, 6)}{line("M11 28h34M11 38h24M11 48h34", GREY, 4)}{line("M11 62h34", INK, 6)}</g></svg>
    <path d="M154 96h76v30h-76z" fill={INK} /><path d="M160 92h64v6h-64z" fill="#cbbcff" />
  </>,
  // Three things to do today; the one that matters gets done.
  ai: <>
    {[[14, SUN], [56, "#ffffff"], [98, "#ffffff"]].map(([y, fill], i) => (
      <g key={i} className="s-in" style={at(i * 0.16)}><path d={`M20 ${y}h200v36H20z`} fill={fill as string} />
        <path d={`M30 ${+y + 9}h18v18h-18z`} fill={PAPER} stroke={NAVY} strokeWidth="3" />{line(`M60 ${+y + 13}h${[104, 84, 118][i]}`, NAVY, 6)}{line(`M60 ${+y + 25}h${[70, 110, 58][i]}`, i ? GREY : "#8a6200", 4)}</g>))}
    <path className="s-draw" style={at(1.1)} pathLength={1} d="M32 32L39 39L54 16" stroke={COBALT} strokeWidth="6" fill="none" />
    <g className="s-pop" style={at(0.75)}><circle cx="200" cy="32" r="11" fill={RED} /><path d="M198 25h4v9h-4zM198 36h4v4h-4z" fill="#fff" /></g>
  </>,
  // What was sold, what will be, and the order placed in time.
  analytics: <>
    {line("M22 12V128H230", INK, 4)}{line("M22 98H230M22 68H230M22 38H230", "#c3c9ec", 2)}<path d="M136 12h94v114h-94z" fill="#ffffff70" />
    <path className="s-draw" style={at(0.1)} pathLength={1} d="M26 60L52 76L78 56L104 88L136 70" stroke={NAVY} strokeWidth="7" fill="none" strokeLinejoin="round" />
    <g className="s-wipe" style={at(1.15)}><path d="M136 70L162 52L188 60L222 26" stroke={COBALT} strokeWidth="6" strokeDasharray="11 7" fill="none" /></g>
    <g className="s-drop" style={at(1.7)}><Box x={172} y={126} w={40} h={34} fill={SUN} /></g>
  </>,
};

export function ModuleScene({ name, large = false }: { name: string; large?: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const e = svg.current!, line = e.closest("a") ?? e;
    let started = -Infinity;
    const run = (event?: Event) => { if (event?.type !== "pointerdown" && performance.now() - started < 3000) return; started = performance.now(); e.removeAttribute("data-run"); void e.getBoundingClientRect(); e.setAttribute("data-run", ""); };
    const watch = new IntersectionObserver(([x]) => { if (x.isIntersecting) { run(); watch.disconnect(); } }, { threshold: 0.6 });
    watch.observe(e);
    line.addEventListener("pointerenter", run); e.addEventListener("pointerdown", run);
    return () => { watch.disconnect(); line.removeEventListener("pointerenter", run); e.removeEventListener("pointerdown", run); };
  }, []);
  return <span className={large ? "scene-wrap large" : "scene-wrap"} data-world={name}><svg ref={svg} className={large ? "scene large" : "scene"} viewBox="0 0 240 150" aria-hidden="true" focusable="false">{SCENES[name]}</svg></span>;
}
