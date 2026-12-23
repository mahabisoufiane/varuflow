"use client";

/* A conveyor belt between two sections. It is the page's own scrolling that drives it, and what is on it can be poked. */
import { useEffect, useRef } from "react";
import { burst, calm } from "./burst";

const GOODS: [string, number][] = [["sun0", 104], ["kraft0", 86], ["white0", 112], ["kraft0", 124], ["sun0", 78], ["kraft0", 100], ["white0", 82]];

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
      <div className="belt-goods">{[0, 1, 2, 3, 4, 5].flatMap((k) => GOODS.map(([kind, w], i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <span key={`${k}${i}`} onPointerDown={poke}><img src={`/film/${kind}.webp`} alt="" width={w} height={Math.round(w * 0.81)} loading="lazy" draggable={false} /></span>)))}</div>
      <div className="belt-rollers">{Array.from({ length: 40 }, (_, i) => <i key={i} />)}</div>
    </div>
  );
}
