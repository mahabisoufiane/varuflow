<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Varuflow site — stack rules (strict)

- **Latest only**: Next.js 16.2 App Router, TypeScript strict, React 19.2 with
  the React Compiler enabled (`reactCompiler: true` in next.config.ts).
  No Next 13/14 patterns — consult `node_modules/next/dist/docs/` before
  writing any Next.js code.
- **Async request APIs everywhere**: `params`, `searchParams`, `cookies()`,
  `headers()` are Promises — always `await` (or `use()`) them.
- **proxy.ts, not middleware.ts** (the middleware convention is deprecated).
- **Turbopack only** — never add a webpack config.
- **Styling**: colours and fonts are tokens in `@theme` in `src/app/globals.css`; everything else is plain CSS by section
  in `src/app/site.css`. There is no `tailwind.config.js` and there must never be one.
- **Design**: a winter day in print inks. Cobalt is the brand, sun is only the goods and the disc on the main button, and coral,
  mint, lilac and pink give each page its own world (`data-world` in `site.css`). Goods are photographic; small pictures are flat and plain. One typeface, Bricolage Grotesque. No stock photos, no icon cards, no decorative gradients.
- **The film** (`public/film`, `src/components/film/ProductFilm.tsx`): a rendered studio film, wide and square, with no words in
  it. Its figures are HTML cards that follow `track.ts`, which the renderer writes. The same rendered cartons are used in the
  belt, the price list, the presses and the curtain. `ModuleScene` holds the six small pictures. Nothing drawn like a cartoon.
- **Buttons** are pills without outlines. `.button.go` (dark with a yellow disc, white on dark ground) starts the trial, sends the
  demo request or turns the sample order into its invoice. Everything else is `.button.line`, a tint of the ground.
- **Phones**: login stays visible, everything pressable is at least 44 px, nothing sticks out at 320 px, and both
  languages use the same type scale.
- **First screen** of the home and solution pages: stock and invoicing. Point of sale stays in module and pricing content.
- **The sample invoice** lives in `src/content/sample-invoice.ts`; its sums are computed, its names are made up.
- **Movement** (`src/components/motion`): goods and paper move, and everything pressed answers. `Alive` marks what has been reached
  (`data-run`), throws cartons at a press and pushes the next page in; `Words` puts titles down; `Belt` is driven by the
  scroll. The finished state is always the plain CSS state, so nothing is hidden without JavaScript. Anything that runs by itself
  for more than five seconds has a pause button and stops off screen. With "reduce motion" all of it stands still.
- **Nothing from the browser itself is seen**: no default bubbles, drop-downs, buttons or focus rings. Messages are ours, in the
  page's language, under their own field, and say what to do.
- **Before anything is shown to the owner**: every changed page on a phone (393 px, phone set to English) and at 1440, each
  button pressed, forms sent empty, wrong, failing and right, film frames looked at in full size. A fault seen is fixed or told.
- **Test**: `npm run build && npm start`, then `node test/site.spec.mjs`.
- **i18n**: next-intl with `/sv` (default) and `/en`, `[locale]` segment,
  `localePrefix: "always"`. Use `Link`/`useRouter` from `@/i18n/navigation`,
  never `next/link` directly.
- **Server components by default**; add `"use client"` only when required.
- **Facts discipline**: pricing, module names, limits and vertical copy are
  REAL product facts pulled from the main repo (`frontend/src/lib/plan.ts`,
  `frontend/messages/*.json`, verticals.ts). Never invent numbers or
  features. `src/lib/pricing.ts` and `src/content/**` are the only places
  business facts may live — pages must import from there, never hardcode.
