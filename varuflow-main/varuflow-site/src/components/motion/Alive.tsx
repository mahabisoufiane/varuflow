"use client";

/* What makes the pages answer: light spreads through what is pressed, pages change with a short step, and lists, prices and
   titles come alive when they are reached. Everything is finished without it, and it keeps still with "reduce motion". */
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { calm } from "./calm";
import { below, whenSeen } from "./seen";

// Each one starts by itself when it is reached: the second price waits until the second price is on screen.
const SEEN = ".large, .plan dl div, .ledger li, .pains article, .faq details, .compare tbody tr, .does article";
const PLANS = ".plan";
const PRESSED = ".button, .film-play, .switch button, .menu-button";

export function Alive() {
  const path = usePathname(), router = useRouter();
  const away = useRef(0);

  useEffect(() => {
    const page = document.documentElement;
    if (away.current) {
      clearTimeout(away.current); away.current = 0;
      page.classList.remove("leaving"); page.classList.add("arrived"); setTimeout(() => page.classList.remove("arrived"), 420);
    }
    if (calm()) return;
    const start = (e: HTMLElement) => { e.removeAttribute("data-wait"); e.setAttribute("data-run", ""); };
    const plans = [...document.querySelectorAll<HTMLElement>(PLANS)];
    plans.filter(below).forEach((e) => e.setAttribute("data-wait", ""));
    const stops = [whenSeen(document.querySelectorAll<HTMLElement>(SEEN), start, 0.35), whenSeen(plans, start, 0.45)];
    return () => stops.forEach((stop) => stop());
  }, [path]);

  useEffect(() => {
    const press = (event: PointerEvent) => {
      const e = (event.target as Element).closest?.<HTMLElement>(PRESSED);
      if (!e || calm()) return;
      // The light lies over the button, not in it: the button's text belongs to the page and may change at the same press.
      const r = e.getBoundingClientRect(), pane = document.createElement("div"), light = document.createElement("span");
      pane.className = "press-light"; pane.setAttribute("aria-hidden", "true");
      Object.assign(pane.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: getComputedStyle(e).borderRadius });
      light.style.left = `${event.clientX - r.left}px`; light.style.top = `${event.clientY - r.top}px`;
      light.addEventListener("animationend", () => pane.remove());
      pane.append(light); (e.closest("dialog") ?? document.body).append(pane);
    };
    const click = (event: MouseEvent) => {
      const a = (event.target as Element).closest?.("a");
      if (!a || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || a.target || calm()) return;
      const to = new URL(a.href, location.href);
      if (to.origin !== location.origin || to.pathname === location.pathname || away.current) return;
      event.preventDefault();
      document.documentElement.classList.add("leaving");
      setTimeout(() => router.push(to.pathname + to.search), 150);
      // If the new page does not come, the old one comes back.
      away.current = window.setTimeout(() => { away.current = 0; document.documentElement.classList.remove("leaving"); }, 5000);
    };
    window.addEventListener("pointerdown", press); window.addEventListener("click", click, true);
    return () => { window.removeEventListener("pointerdown", press); window.removeEventListener("click", click, true); };
  }, [router]);

  return null;
}
