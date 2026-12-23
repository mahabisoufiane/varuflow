/* Everything that is seen in the film, drawn like a screen print: few inks, hatched shadows, a little grain (site.css).
   Parts that move carry data-part and get their place, and the colours of the day, from story.ts. */
import { FLAKES, STEP, type Frame } from "./story";

interface Words { coffee: string; pieces: string; stock: string; shop: string; invoice: string; total: string; paid: string }
const NAVY = "#171c4e", INK = "#12153a", COBALT = "#3a45f5", SUN = "#ffc933", CORAL = "#ff6a45", MINT = "#a3ecd0", LILAC = "#cbbcff", PINK = "#ffc0d8", PAPER = "#ffffff";
const BOXES = ["#f3a77c", "#e88d60", "#f9c49f", PINK, LILAC];

export function Scenery({ first, words, id }: { first: Frame; words: Words; id: string }) {
  const part = (name: string) => {
    const { "stroke-dashoffset": dash, "stop-color": stop, ...rest } = first[name];
    return { "data-part": name, ...rest, ...(dash === undefined ? {} : { strokeDashoffset: dash }), ...(stop === undefined ? {} : { stopColor: String(stop) }) };
  };
  const shade = `url(#${id}-hatch)`;
  const limb = (name: string, colour: string, width: number, cap: "round" | "butt" = "round") => <path {...part(name)} fill="none" stroke={colour} strokeWidth={width} strokeLinecap={cap} strokeLinejoin="round" />;
  const boot = (name: string, colour: string) => <path {...part(name)} d="M-17 -16h29q2 9 14 11q14 3 13 14h-56z" fill={colour} />;

  const back = (who: string, c: Look) => (
    <g {...part(`${who}-back`)}>
      {limb(`${who}-far-arm`, c.dark, 27)}<circle {...part(`${who}-far-hand`)} r="13" fill={c.skinDark} />
      {limb(`${who}-far-leg`, c.legsDark, 36)}{c.band && limb(`${who}-far-band`, PINK, 36, "butt")}{boot(`${who}-far-boot`, INK)}
    </g>
  );
  const front = (who: string, c: Look) => (
    <g {...part(`${who}-front`)}>
      {limb(`${who}-near-leg`, c.legs, 40)}{c.band && limb(`${who}-near-band`, PAPER, 40, "butt")}{boot(`${who}-near-boot`, NAVY)}
      <g {...part(`${who}-body`)}>
        <path d="M-32 -112C-46 -150 -47 -196 -34 -222Q-22 -242 4 -241Q30 -238 35 -212C41 -176 36 -146 28 -112Z" fill={c.top} />
        <path d="M-32 -112C-46 -150 -47 -196 -34 -222Q-28 -232 -18 -237C-24 -196 -22 -150 -12 -112Z" fill={shade} />
        {c.apron
          ? <><path d="M2 -208h32c5 30 2 62 -5 112h-50q4 -36 6 -52z" fill={c.apron} /><path d="M4 -160h24v24h-24z" fill="none" stroke={PAPER} strokeWidth="3" /></>
          : <><path d="M-43 -172h81v13h-82z" fill={PAPER} /><path d="M12 -238q14 60 6 126" fill="none" stroke={c.dark} strokeWidth="4" /><path d="M20 -206h13v18h-14z" fill={c.dark} /></>}
      </g>
      <g {...part(`${who}-head`)}>
        <path d="M-10 -248h26v28h-26z" fill={c.skinDark} />
        {c.curls && <g fill={c.hair}><circle cx="-22" cy="-268" r="17" /><circle cx="-26" cy="-288" r="16" /><circle cx="-10" cy="-304" r="18" /><circle cx="12" cy="-306" r="15" /><circle cx="-12" cy="-280" r="20" /></g>}
        <path d="M-18 -290h34q14 0 14 15v18q0 24 -25 24q-24 0 -24 -26z" fill={c.skin} />
        <ellipse cx="36" cy="-264" rx="14" ry="11" fill={c.skin} /><path d="M24 -258q14 10 25 0" stroke={c.skinDark} strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="16" cy="-252" r="7" fill={CORAL} opacity=".45" />
        {c.curls
          ? <><circle cx="4" cy="-298" r="14" fill={c.hair} /><circle cx="21" cy="-297" r="11" fill={c.hair} /><circle cx="-7" cy="-250" r="5" fill="none" stroke={MINT} strokeWidth="4" /><path d="M16 -243q8 5 14 0" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" /></>
          : <><path d="M-20 -272q10 2 12 18q14 8 20 4q12 -3 24 3q2 30 -26 31q-32 0 -32 -36z" fill={c.hair} /><path d="M12 -243q8 4 14 0" stroke={PAPER} strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M-23 -280q-2 -38 26 -38q28 0 29 38z" fill={c.cap} /><path d="M-27 -290q30 -8 63 0v15q-32 -8 -63 0z" fill={COBALT} /><circle cx="2" cy="-323" r="10" fill={PAPER} /></>}
        <circle cx="22" cy="-271" r="3.6" fill={INK} />
        <path d="M-9 -270q-9 0 -7 9q4 7 10 2" fill={c.skinDark} />
      </g>
      {limb(`${who}-near-arm`, c.sleeve, 29)}<circle {...part(`${who}-near-hand`)} r="14" fill={c.skin} />
    </g>
  );

  return (
    <svg viewBox="-298 -440 596 520" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
      <defs>
        <pattern id={`${id}-hatch`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 1.2h6" stroke={INK} strokeWidth="1.9" opacity=".34" /></pattern>
        <linearGradient id={`${id}-sky`} gradientUnits="userSpaceOnUse" x1="0" y1="-470" x2="0" y2="-60"><stop offset="0" {...part("sky-top")} /><stop offset="1" {...part("sky-low")} /></linearGradient>
        <linearGradient id={`${id}-beam`}><stop offset="0" stopColor="#fff2b8" stopOpacity=".9" /><stop offset="1" stopColor="#fff2b8" stopOpacity="0" /></linearGradient>
      </defs>
      <path d="M-3000 -2400h6000v2500h-6000z" fill={`url(#${id}-sky)`} />
      <g {...part("stars")} fill="#fff">{Array.from({ length: 26 }, (_, i) => <circle key={i} cx={(i * 331) % 1500 - 750} cy={-440 + ((i * 97) % 190)} r={1.3 + (i % 3) * 0.7} />)}</g>
      <g {...part("sun")}><circle r="54" fill="#fff3cd" /><circle r="82" fill="#fff3cd" opacity=".3" /></g>
      <g {...part("hills")}><path {...part("hill-far")} d="M-1400 -92Q-900 -250 -420 -150T500 -190T1300 -140T2100 -200T3000 -110V60H-1400Z" /><path {...part("hill-near")} d="M-1400 -60Q-700 -160 -100 -90T900 -120T1900 -90T3000 -70V60H-1400Z" /></g>
      <g {...part("forest")}>{Array.from({ length: 34 }, (_, i) => <Spruce key={i} x={600 + i * 76 + ((i * 37) % 29)} s={0.62 + ((i * 7) % 5) * 0.1} colour={i % 2 ? "#5560d8" : "#4650c4"} shade={shade} />)}</g>
      <path {...part("ground")} d="M-3000 -16h6000v600h-6000z" />

      <g {...part("world")}>
        <path d="M1405 -5h5400v46h-5400z" fill="#2b3180" /><path d="M1405 18h5400" stroke={MINT} strokeWidth="4" strokeDasharray="46 38" />
        <House x={1990} colour={CORAL} shade={shade} /><Spruce x={2190} s={1.35} colour={COBALT} shade={shade} /><Spruce x={2285} s={1} colour={NAVY} shade={shade} />
        <path d="M2420 -8v-150" stroke={INK} strokeWidth="8" /><path d="M2344 -216h142l26 29l-26 29h-142z" fill={COBALT} stroke="#fff" strokeWidth="5" /><text x="2416" y="-179" textAnchor="middle" fontSize="22" fill="#fff" className="film-type">Stockholm</text>
        <House x={2690} colour={PINK} shade={shade} /><Spruce x={2590} s={1.15} colour={NAVY} shade={shade} /><Spruce x={2900} s={1.5} colour={COBALT} shade={shade} /><Spruce x={2990} s={1.05} colour={NAVY} shade={shade} /><Spruce x={3180} s={1.3} colour={COBALT} shade={shade} />
        <path d="M3290 -8V-270q0 -26 30 -26" stroke={INK} strokeWidth="8" fill="none" /><path d="M3312 -304h38l10 18h-58z" fill={INK} />

        {/* The shop */}
        <path d="M3400 -8V-366H3900V-8Z" fill={COBALT} /><path d="M3800 -8V-366H3900V-8Z" fill={shade} /><path d="M3386 -394h528v34h-528z" fill={NAVY} /><path d="M3386 -404q60 -14 130 -4t150 -4t130 4t118 2v14h-528z" fill="#fff" />
        <path d="M3806 -230h76v222h-76z" fill={NAVY} stroke="#fff" strokeWidth="8" /><circle cx="3868" cy="-112" r="6" fill={CORAL} />
        <path {...part("night")} d="M1405 -2400h5400v2460h-5400z" fill="#1c1a6b" />
        <text x="3650" y="-308" textAnchor="middle" fontSize="38" fill="#fff3cd" className="film-type">{words.shop}</text>
        <path d="M3428 -230h330v150h-330z" fill="#ffdfa8" stroke="#fff" strokeWidth="9" /><path d="M3428 -152h330" stroke="#fff" strokeWidth="6" />
        {[3452, 3492, 3532, 3612, 3652, 3700].map((x, i) => <g key={x}><path d={`M${x} -156v-${26 + (i % 3) * 9}h26v${26 + (i % 3) * 9}z`} fill={[CORAL, MINT, LILAC][i % 3]} /><path d={`M${x + 16} -156v-${26 + (i % 3) * 9}h10v${26 + (i % 3) * 9}z`} fill={shade} /></g>)}
        {Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${3404 + i * 49} -270h49v44a24.5 22 0 0 1 -49 0z`} fill={i % 2 ? "#fff" : CORAL} />)}<path d="M3404 -270h490v14h-490z" fill={shade} />
        <g {...part("glow")}><path d="M3428 -80h330l60 78h-450z" fill="#ffdfa8" opacity=".3" /><path d="M3306 -286h50l60 282h-170z" fill="#ffe9b0" opacity=".34" /><path d="M1948 -86h40v42h-40zM2648 -86h40v42h-40zM1974 -136h32v26h-32zM2674 -136h32v26h-32z" fill="#ffe08a" /></g>
        <path d={`M${STEP.x - 74} ${STEP.y + 33}h148v11h-148zM${STEP.x - 58} ${STEP.y + 44}h13v46h-13zM${STEP.x + 45} ${STEP.y + 44}h13v46h-13z`} fill="#c8623c" /><path d={`M${STEP.x - 74} ${STEP.y + 39}h148v5h-148z`} fill={shade} />

        {/* The warehouse */}
        <path d="M-1400 -2400H1405V-5H-1400Z" fill="#dfe4ff" />{Array.from({ length: 24 }, (_, i) => <path key={i} d={`M${-1380 + i * 116} -2400V-5`} stroke="#ced4ff" strokeWidth="3" />)}
        <path d="M-1400 -5H1405V600H-1400Z" fill="#9aa4f2" /><path d="M-1400 -5H1405V9H-1400Z" fill={shade} />
        {[-1000, -560, 1010, 1140].map((x) => <g key={x}><path d={`M${x} -404h100v86h-100z`} fill="#ffe3d6" stroke={COBALT} strokeWidth="8" /><path d={`M${x + 50} -404v86`} stroke={COBALT} strokeWidth="6" /><path d={`M${x + 4} -346q30 -26 92 -4v28h-92z`} fill="#b9b0f6" /></g>)}
        <path d="M-1400 -424H1405" stroke={COBALT} strokeWidth="12" />{[-780, -330, 120, 690, 1200].map((x) => <g key={x}><path d={`M${x} -2400V-404`} stroke={NAVY} strokeWidth="4" /><path d={`M${x - 34} -384q0 -26 34 -28q34 2 34 28z`} fill={CORAL} /><path d={`M${x - 14} -384a14 9 0 0 0 28 0z`} fill="#fff3cd" /></g>)}
        <path d="M1379 -2400h26V-318h-26z" fill={COBALT} /><path d="M1379 -346h26v28h-26z" fill={CORAL} />
        <path d="M1240 -5h165v11h-165z" fill={CORAL} /><path d="M1240 -5l14 11h16l-14 -11zM1280 -5l14 11h16l-14 -11zM1320 -5l14 11h16l-14 -11zM1360 -5l14 11h16l-14 -11z" fill="#fff" />
        <Rack from={-920} bays={3} shade={shade} /><Rack from={-236} bays={3} shade={shade} />
        <Rack from={300} bays={2} gap shade={shade} />
        <g transform="translate(566 -140)">
          <g {...part("tag")}>
            <path d="M-68 -10h136v58h-136z" fill={PAPER} stroke={NAVY} strokeWidth="6" />
            <text x="-56" y="26" fontSize="17" fill="#51567c" className="film-type">{words.stock}</text>
            <svg x="0" y="-6" width="64" height="50" viewBox="0 0 62 50"><g {...part("count")}><text x="30" y="38" textAnchor="middle" fontSize="38" fill={NAVY} className="film-type">48</text><text x="30" y="82" textAnchor="middle" fontSize="38" fill="#d8330f" className="film-type">24</text></g></svg>
          </g>
        </g>
        {/* The packing bench with the printer over it */}
        <path d="M778 -72h270v14h-270z" fill="#f3a77c" /><path d="M778 -64h270v6h-270z" fill={shade} /><path d="M796 -58h16v53h-16zM1014 -58h16v53h-16z" fill="#c8623c" /><path d="M812 -34h202v8h-202z" fill="#c8623c" />
        <path d="M978 -72v-196M850 -268h140" stroke={COBALT} strokeWidth="11" /><path d="M834 -308q0 -6 6 -6h88q6 0 6 6v44h-100z" fill={NAVY} /><path d="M850 -268h68v6h-68z" fill={LILAC} /><circle {...part("lamp")} cx="916" cy="-294" r="6" fill={MINT} />
        <path d="M996 -72v-34h40v34z" fill={PINK} /><circle cx="1016" cy="-119" r="16" fill="none" stroke={LILAC} strokeWidth="10" />

        {back("worker", WORKER)}{back("keeper", KEEPER)}
        <Carton moving={part("carton")} shape={part("carton-shape")} words={words} on={part("note-on")} shade={shade} />

        {/* The van */}
        <ellipse {...part("puff")} rx="24" ry="13" fill="#fff" />
        <g {...part("van")}>
          <path {...part("beam")} d="M436 -110L820 -170V20L436 -88Z" fill={`url(#${id}-beam)`} />
          <ellipse cx="215" cy="4" rx="240" ry="10" fill={INK} opacity=".35" />
          <g {...part("van-body")}>
            <g {...part("van-door")}><path d="M0 -232h-86v180h86z" fill={LILAC} stroke={NAVY} strokeWidth="5" /><path d="M-66 -142h24" stroke={NAVY} strokeWidth="8" /></g>
            <path d="M0 -222Q0 -246 24 -246H288Q322 -246 342 -216L372 -166Q444 -156 444 -110V-54Q444 -36 426 -36H0Z" fill="#fff" />
            <path d="M0 -92H444V-54Q444 -36 426 -36H0Z" fill={COBALT} /><path d="M0 -60H444V-54Q444 -36 426 -36H0Z" fill={shade} />
            <path d="M0 -222Q0 -246 24 -246H60Q30 -150 44 -92H0Z" fill={shade} />
            <path d="M296 -222h14q14 0 21 12l28 48h-63z" fill="#9fd9ff" />
            <circle cx="322" cy="-180" r="16" fill="#b67b52" /><circle cx="338" cy="-178" r="6" fill="#b67b52" /><path d="M304 -184q0 -18 18 -18q18 0 18 18z" fill={CORAL} /><path d="M302 -161q3 -14 19 -14q15 1 19 14z" fill={NAVY} />
            <path d="M282 -240V-42" stroke={LILAC} strokeWidth="4" /><path d="M300 -128h22" stroke={NAVY} strokeWidth="7" strokeLinecap="round" />
            <path d="M428 -124q16 2 16 14v14h-16z" fill="#fff2b8" /><path d="M0 -122h9v28h-9z" fill={CORAL} /><path d="M408 -46h44v14h-44z" fill={NAVY} />
            <text x="30" y="-140" fontSize="50" fill={COBALT} className="film-type">varuflow</text>
          </g>
          {[["wheel-a", 88], ["wheel-b", 352]].map(([name, x]) => <g key={name} transform={`translate(${x} -34)`}><path d="M-48 -2a48 48 0 0 1 96 0z" fill={NAVY} /><g {...part(name as string)}><circle r="37" fill={INK} /><circle r="19" fill={PINK} /><path d="M0 -17V17M-15 -8.500L15 8.500M-15 8.500L15 -8.500" stroke={INK} strokeWidth="5" /></g></g>)}
        </g>
        <g {...part("cat")}>
          <g {...part("cat-body")}>
            <path {...part("tail")} fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round" />
            <path d="M-22 0C-28 -30 -10 -44 6 -44C20 -42 22 -20 20 0Z" fill={INK} /><path d="M10 -34q10 8 8 24q-10 -4 -8 -24z" fill="#fff" />
            <g {...part("cat-head")}><path d="M-9 -58L-7 -78L4 -68L14 -68L24 -78L27 -58Q27 -40 9 -40Q-9 -40 -9 -58Z" fill={INK} /><g {...part("blink")}><circle cx="7" r="3.600" fill={SUN} /><circle cx="20" r="3.600" fill={SUN} /></g><path d="M12 -47h5l-2.500 3z" fill={PINK} /><path d="M24 -47l14 -3M24 -44l14 2" stroke="#fff" strokeWidth="1.500" /></g>
            <path d="M4 0q0 -8 8 -8t9 8z" fill="#fff" />
          </g>
        </g>
        {front("worker", WORKER)}{front("keeper", KEEPER)}

        <g {...part("note")}><path d="M-22 0h44v52h-44z" fill={PAPER} /><path d="M-15 12h30M-15 22h30M-15 32h18" stroke={COBALT} strokeWidth="4" /></g>
        <g {...part("invoice")}>
          <path d="M-100 -133h226v300h-226z" fill={PINK} /><path d="M-108 -142h226v300h-226z" fill={MINT} /><path d="M-116 -150h226v300h-226z" fill={PAPER} />
          <text x="-98" y="-112" fontSize="29" fill={NAVY} className="film-type">{words.invoice}</text><path d="M-98 -98h190" stroke={COBALT} strokeWidth="7" />
          {[-72, -48, -24, 0, 24].map((y, i) => <path key={y} {...part(`row-${i}`)} d={`M-98 ${y}h${[190, 160, 190, 130, 176][i]}`} stroke="#c3c9ec" strokeWidth="8" pathLength={100} strokeDasharray="100" />)}
          <path d="M-98 88h190" stroke={COBALT} strokeWidth="7" /><text x="92" y="130" textAnchor="end" fontSize="33" fill={NAVY} className="film-type">{words.total}</text>
          <g {...part("stamp")}><path d="M-92 -34h178v66h-178z" fill="#ffffffd9" stroke="#e23a12" strokeWidth="9" /><text x="-3" y="15" textAnchor="middle" fontSize="42" fill="#e23a12" className="film-type">{words.paid}</text></g>
        </g>
      </g>
      <g {...part("snow")}>{FLAKES.map((f, i) => <circle key={i} {...part(`flake-${i}`)} r={f.s} fill="#fff" />)}</g>
      <path {...part("sheet")} d="M-3000 -2400h6000v3000h-6000z" fill={COBALT} />
    </svg>
  );
}

interface Look { skin: string; skinDark: string; hair: string; cap?: string; top: string; sleeve: string; dark: string; legs: string; legsDark: string; band?: boolean; apron?: string; curls?: boolean }
/* Coral winter workwear for the warehouse; a mint apron for the shop. */
const WORKER: Look = { skin: "#f4bd9a", skinDark: "#dd9871", hair: "#8a3d1d", cap: MINT, top: CORAL, sleeve: "#f4572f", dark: "#c93f1b", legs: NAVY, legsDark: "#0d1033", band: true };
const KEEPER: Look = { skin: "#a86b45", skinDark: "#8a5434", hair: "#1c1233", top: LILAC, sleeve: "#b8a5f7", dark: "#957fe0", legs: "#e23a72", legsDark: "#b32556", apron: "#1f8f73", curls: true };

function Spruce({ x, s, colour, shade }: { x: number; s: number; colour: string; shade: string }) {
  return <g transform={`translate(${x} -8) scale(${s})`}><path d="M-7 0h14v-26h-14z" fill={INK} /><path d="M0 -176Q30 -120 58 -20Q30 -8 0 -14Q-30 -8 -58 -20Q-30 -120 0 -176Z" fill={colour} /><path d="M0 -176Q30 -120 58 -20Q36 -10 14 -13Q26 -90 0 -176Z" fill={shade} /><path d="M0 -176Q12 -152 24 -122Q12 -132 4 -120Q-8 -132 -22 -124Q-12 -152 0 -176ZM-34 -92Q-16 -76 -4 -88Q12 -72 36 -88L42 -70Q18 -56 0 -68Q-20 -54 -42 -70ZM-50 -46Q-24 -30 -4 -42Q20 -28 52 -44L56 -26Q24 -14 0 -24Q-26 -12 -57 -26Z" fill="#fff" /></g>;
}
function House({ x, colour, shade }: { x: number; colour: string; shade: string }) {
  return <g transform={`translate(${x} -8)`}><path d="M-90 0V-108L0 -172L90 -108V0Z" fill={colour} /><path d="M0 -172L90 -108V0H50V-134Z" fill={shade} /><path d="M46 -202h26v64h-26z" fill={NAVY} /><path d="M-108 -98Q-60 -150 0 -182Q60 -150 108 -98Q104 -86 92 -92Q50 -134 0 -160Q-50 -134 -92 -92Q-104 -86 -108 -98Z" fill="#fff" /><path d="M-58 -78h40v42h-40zM-16 -128h32v26h-32z" fill="#fff2d6" stroke="#fff" strokeWidth="6" /><path d="M-38 -78v42" stroke="#fff" strokeWidth="4" /><path d="M18 -82h40V0h-40z" fill={NAVY} stroke="#fff" strokeWidth="6" /></g>;
}
/** Pallet racking. The bay with a gap is where the yellow carton stands. */
function Rack({ from, bays, gap, shade }: { from: number; bays: number; gap?: boolean; shade: string }) {
  const W = 172, H = 356, shelves = [-20, -152, -274];
  return (
    <g transform={`translate(${from} 0)`}>
      {Array.from({ length: bays }, (_, b) => shelves.map((y, s) => [0, 1].map((n) => {
        if (gap && b === 1 && s === 1) return null;
        const h = 54 + ((b * 3 + s * 5 + n * 7) % 4) * 11, w = 66 + ((b + s + n) % 3) * 4, x = b * W + 14 + n * 76;
        return <g key={`${b}${s}${n}`}><path d={`M${x} ${y - h}h${w}v${h}h-${w}z`} fill={BOXES[(b * 2 + s * 3 + n * 4 + (from & 3)) % 5]} /><path d={`M${x + w * 0.68} ${y - h}h${w * 0.32}v${h}h-${w * 0.32}z`} fill={shade} /><path d={`M${x + w / 2 - 6} ${y - h}h12v${h / 2.6}h-12z`} fill="#fff" opacity=".55" /><path d={`M${x + 9} ${y - 20}h22v11h-22z`} fill="#fff" /></g>;
      })))}
      {shelves.map((y) => <g key={y}><path d={`M-6 ${y}h${bays * W + 12}v14h-${bays * W + 12}z`} fill={CORAL} /><path d={`M-6 ${y + 8}h${bays * W + 12}v6h-${bays * W + 12}z`} fill={shade} /></g>)}
      {Array.from({ length: bays + 1 }, (_, b) => <path key={b} d={`M${b * W - 7} -${H}h14v${H - 5}h-14z`} fill={COBALT} />)}
    </g>
  );
}
function Carton({ words, moving, shape, on, shade }: { words: Words; moving: object; shape: object; on: object; shade: string }) {
  return (
    <g {...moving}><g {...shape}>
      <path d="M-41 -33h82v66h-82z" fill={SUN} /><path d="M18 -33h23v66h-23z" fill={shade} /><path d="M-41 -33h82v7h-82z" fill="#ffe08a" /><path d="M-8 -33h16v22h-16z" fill="#fff" opacity=".7" />
      <text x="-34" y="10" fontSize="16" fill={INK} className="film-type">{words.coffee}</text><text x="-34" y="26" fontSize="14" fill={INK} className="film-type">{words.pieces}</text>
      <g {...on}><path d="M6 -24h32v42h-32z" fill={PAPER} /><path d="M12 -15h20M12 -7h20M12 1h12" stroke={COBALT} strokeWidth="3.500" /></g>
    </g></g>
  );
}
