/* Runs once for each element, at the moment enough of it can really be seen. Measured by hand on scroll, because the
   margins of an IntersectionObserver are ignored when the site is shown inside another page. */
export function whenSeen(elements: Iterable<HTMLElement>, run: (e: HTMLElement) => void, part = 0.3) {
  const left = new Set(elements);
  let frame = 0;
  const look = () => {
    frame = 0;
    const tall = window.innerHeight, end = window.scrollY + tall >= document.documentElement.scrollHeight - 4;
    for (const e of left) {
      const r = e.getBoundingClientRect(), shown = Math.min(r.bottom, tall) - Math.max(r.top, 0);
      if (shown <= 0 || (!end && shown < Math.min(r.height * part, tall * 0.4))) continue;
      left.delete(e);
      run(e);
    }
    if (!left.size) stop();
  };
  const ask = () => { frame ||= requestAnimationFrame(look); };
  const stop = () => { window.removeEventListener("scroll", ask); window.removeEventListener("resize", ask); cancelAnimationFrame(frame); };
  window.addEventListener("scroll", ask, { passive: true });
  window.addEventListener("resize", ask);
  ask();
  return stop;
}

/** Not on screen yet: it may be put in its starting position without anybody seeing it jump. */
export const below = (e: HTMLElement) => e.getBoundingClientRect().top > window.innerHeight;
