"use client";

/* What makes the pages answer: a press throws cartons, a link pushes the next page in behind a pile of cartons, and lists, prices and
   titles come alive when they are reached. Everything is drawn finished without it, and it keeps still with "reduce motion". */
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { burst, calm, fetchCartons } from "./burst";

const SEEN = ".large, .ledger, .plans, .pains article, .faq, .compare tbody tr, .paper.does";
const WORLDS: [RegExp, string][] = [[/inventory|\/pricing/, "sun"], [/pos|wholesale/, "coral"], [/finance/, "mint"], [/\/ai|restaurants/, "lilac"], [/analytics|retail/, "pink"]];
const EASE = "cubic-bezier(.65, 0, .2, 1)";

export function Alive() {
  const path = usePathname(), router = useRouter();
  const wipe = useRef<HTMLDivElement>(null);
  const away = useRef(0);

  useEffect(() => { const id = setTimeout(fetchCartons, 2500); return () => clearTimeout(id); }, []);

  // The page has changed: the curtain goes on and takes the pile with it.
  useEffect(() => {
    const e = wipe.current!;
    if (away.current) {
      clearTimeout(away.current); away.current = 0;
      const out = e.animate([{ transform: "none" }, { transform: "translateX(calc(100vw + 420px))" }], { duration: 620, delay: 60, easing: EASE, fill: "both" });
      out.onfinish = () => { e.hidePopover?.(); e.getAnimations().forEach((a) => a.cancel()); };
    }
    const watch = new IntersectionObserver((all) => all.forEach((x) => { if (x.isIntersecting) { x.target.setAttribute("data-run", ""); watch.unobserve(x.target); } }), { rootMargin: "0px 0px -6% 0px" });
    document.querySelectorAll(SEEN).forEach((x) => watch.observe(x));
    return () => watch.disconnect();
  }, [path]);

  useEffect(() => {
    const press = (event: PointerEvent) => {
      const e = (event.target as Element).closest?.(".button, .film-play, .switch button, .menu-button, summary");
      if (!e || calm()) return;
      e.classList.remove("hit"); void (e as HTMLElement).offsetWidth; e.classList.add("hit");
    };
    const click = (event: MouseEvent) => {
      const target = event.target as Element, button = target.closest?.(".button, .film-play, .switch button, summary");
      if (button) {
        const r = button.getBoundingClientRect(), byKey = event.detail === 0;
        burst(byKey ? r.left + r.width / 2 : event.clientX, byKey ? r.top : event.clientY, button.matches(".button.go") ? 28 : 10);
      }
      const a = target.closest?.("a");
      if (!a || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || a.target || calm()) return;
      const to = new URL(a.href, location.href), e = wipe.current!;
      if (to.origin !== location.origin) {
        // Signing up leaves the site: long enough to see the cartons fly.
        if (a.matches(".button.go")) { event.preventDefault(); setTimeout(() => location.assign(a.href), 480); }
        return;
      }
      if (to.pathname === location.pathname || !e.showPopover || away.current) return;
      event.preventDefault();
      e.style.setProperty("--curtain", `var(--color-${WORLDS.find(([x]) => x.test(to.pathname))?.[1] ?? "cobalt"})`);
      e.showPopover();
      e.animate([{ transform: "translateX(calc(-100vw - 420px))" }, { transform: "none" }], { duration: 520, easing: EASE, fill: "both" }).onfinish = () => router.push(to.pathname + to.search);
      // If the page does not come, the curtain does not stay.
      away.current = window.setTimeout(() => { away.current = 0; e.getAnimations().forEach((x) => x.cancel()); e.hidePopover(); }, 6000);
    };
    window.addEventListener("pointerdown", press); window.addEventListener("click", click, true);
    return () => { window.removeEventListener("pointerdown", press); window.removeEventListener("click", click, true); };
  }, [router]);

  return (
    <div ref={wipe} className="wipe" popover="manual" aria-hidden="true">
      {/* A pile of cartons goes before the curtain, as if it were pushed. */}
      {[["kraft0", 0, 0], ["white0", 1, 0], ["sun0", 0, 1]].map(([kind, column, row]) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`${column}${row}`} src={`/film/${kind}.webp`} alt="" width={170} height={138} style={{ left: `calc(100% + ${Number(column) * 158 - 6 + Number(row) * 40}px)`, bottom: `calc(9vh + ${Number(row) * 104}px)` }} />
      ))}
    </div>
  );
}
