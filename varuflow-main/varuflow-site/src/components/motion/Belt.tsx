"use client";

/* A conveyor belt between two sections. It is the page's own scrolling that drives it, and what is on it can be poked. */
import { useEffect, useRef } from "react";
import { burst, calm } from "./burst";

const SUN = "#ffc933", INK = "#12153a";
const GOODS: [string, number, number][] = [[SUN, 84, 62], ["#ff6a45", 62, 48], ["cat", 74, 78], ["#cbbcff", 98, 84], ["#a3ecd0", 58, 58], ["plant", 54, 96], ["#ffc0d8", 90, 54], [SUN, 60, 74], ["cups", 50, 88], ["#cbbcff", 70, 50], ["#ff6a45", 96, 76]];

function Thing({ kind, w, h }: { kind: string; w: number; h: number }) {
  const box = (fill: string) => <><path d={`M0 0h${w}v${h}H0z`} fill={fill} /><path d={`M${w * 0.7} 0h${w * 0.3}v${h}h-${w * 0.3}z`} fill={INK} opacity=".16" /><path d={`M${w / 2 - 7} 0h14v${h * 0.36}h-14z`} fill="#fff" opacity=".65" /><path d={`M8 ${h - 20}h22v12H8z`} fill="#fff" /></>;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h}>
      {kind === "cat" ? <><path d="M10 74C-6 60 2 36 14 26" stroke={INK} strokeWidth="9" fill="none" strokeLinecap="round" /><path d="M14 78C8 40 28 26 44 26C62 30 62 60 60 78Z" fill={INK} /><path d="M26 24L28 0L42 11L52 11L64 0L68 24Q66 42 47 42Q28 42 26 24Z" fill={INK} /><circle cx="42" cy="22" r="4" fill={SUN} /><circle cx="56" cy="22" r="4" fill={SUN} /><path d="M46 29h6l-3 4z" fill="#ffc0d8" /></>
        : kind === "plant" ? <><path d="M27 60C4 56 0 34 4 20C20 26 28 40 27 60C26 34 30 12 46 2C56 24 48 48 27 60Z" fill="#1f8f73" /><path d="M8 58h38l-6 38H14z" fill="#ff6a45" /></>
        : kind === "cups" ? <>{[0, 22, 44].map((y) => <g key={y}><path d={`M5 ${y + 4}h40l-6 40H11z`} fill="#fff" /><path d={`M8 ${y + 18}h34l-2 12H10z`} fill="#3a45f5" /></g>)}</>
        : box(kind)}
    </svg>
  );
}

export function Belt() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (calm()) return;
    const e = root.current!, row = e.querySelector<HTMLElement>(".belt-goods")!;
    let at = 0, speed = 0, last = window.scrollY, id = 0;
    const tick = () => {
      at += speed; speed *= 0.93;
      const half = row.scrollWidth / 2, x = ((at % half) + half) % half;
      row.style.transform = `translateX(${(x - half).toFixed(1)}px)`; e.style.setProperty("--turn", `${(at * 3).toFixed(0)}deg`);
      id = Math.abs(speed) > 0.05 ? requestAnimationFrame(tick) : 0;
    };
    const scroll = () => { const y = window.scrollY; speed = Math.max(-34, Math.min(34, speed + (y - last) * 0.07)); last = y; if (!id) id = requestAnimationFrame(tick); };
    window.addEventListener("scroll", scroll, { passive: true });
    return () => { window.removeEventListener("scroll", scroll); cancelAnimationFrame(id); };
  }, []);
  const poke = (event: React.PointerEvent<HTMLSpanElement>) => {
    const e = event.currentTarget; if (calm()) return;
    e.classList.remove("hop"); void e.offsetWidth; e.classList.add("hop"); burst(event.clientX, event.clientY, 6);
  };
  return (
    <div className="belt" ref={root} aria-hidden="true">
      <div className="belt-goods">{[0, 1, 2, 3].flatMap((k) => GOODS.map(([kind, w, h], i) => <span key={`${k}${i}`} onPointerDown={poke}><Thing kind={kind} w={w} h={h} /></span>))}</div>
      <div className="belt-rollers">{Array.from({ length: 40 }, (_, i) => <i key={i} />)}</div>
    </div>
  );
}
