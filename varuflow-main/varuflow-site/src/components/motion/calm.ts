/** The visitor has asked for less movement. */
export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
