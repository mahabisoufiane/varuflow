"use client";

/* What makes the pages answer: light spreads through what is pressed, pages change with a short step, and lists, prices and
   titles come alive when they are reached. Everything is finished without it, and it keeps still with "reduce motion". */
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { calm } from "./calm";

const SEEN = ".large, .ledger, .plans, .pains article, .faq, .compare tbody tr, .paper.does";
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
    const watch = new IntersectionObserver((all) => all.forEach((x) => { if (x.isIntersecting) { x.target.setAttribute("data-run", ""); watch.unobserve(x.target); } }), { rootMargin: "0px 0px -6% 0px" });
    document.querySelectorAll(SEEN).forEach((x) => watch.observe(x));
    return () => watch.disconnect();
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
