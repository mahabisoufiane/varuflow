/* Everything that is seen in the film. Parts that move carry data-part and get their place from story.ts. */
import { FLAKES, STEP, type Frame } from "./story";

interface Words { coffee: string; pieces: string; stock: string; shop: string; invoice: string; total: string; paid: string }
const PINE = "#0e3b2d", DEEP = "#071d17", MID = "#1d5443", YELLOW = "#ffcf24", INK = "#10201a", PAPER = "#fdfdfb";
const KRAFT = ["#c99c66", "#bd8e57", "#d4aa77"];

export function Scenery({ first, words }: { first: Frame; words: Words }) {
  const part = (name: string) => {
    const { "stroke-dashoffset": dash, ...rest } = first[name];
    return { "data-part": name, ...rest, ...(dash === undefined ? {} : { strokeDashoffset: dash }) };
  };
  const limb = (name: string, colour: string, width: number, cap: "round" | "butt" = "round") => <path {...part(name)} fill="none" stroke={colour} strokeWidth={width} strokeLinecap={cap} strokeLinejoin="round" />;
  const boot = (name: string, colour: string) => <path {...part(name)} d="M-13 -13h23l5 9q17 1 17 13h-45z" fill={colour} />;

  const back = (who: string, c: Look) => (
    <g {...part(`${who}-back`)}>
      {limb(`${who}-far-arm`, c.dark, 21)}<circle {...part(`${who}-far-hand`)} r="11" fill={c.skinDark} />
      {limb(`${who}-far-leg`, c.legsDark, 31)}{c.band && limb(`${who}-far-band`, "#c9d3cd", 31, "butt")}{boot(`${who}-far-boot`, DEEP)}
    </g>
  );
  const front = (who: string, c: Look) => (
    <g {...part(`${who}-front`)}>
      {limb(`${who}-near-leg`, c.legs, 33)}{c.band && limb(`${who}-near-band`, "#f1f4f2", 33, "butt")}{boot(`${who}-near-boot`, INK)}
      <g {...part(`${who}-body`)}>
        <path d="M-24 -118C-31 -160 -31 -200 -22 -221Q-14 -236 6 -235Q25 -232 27 -208C31 -178 27 -150 22 -118Z" fill={c.top} />
        {c.apron ? <path d="M4 -205h22c5 30 2 60 -2 104h-40l4 -52z" fill={c.apron} /> : <><path d="M-29 -166h57v12h-56z" fill="#f1f4f2" /><path d="M-24 -132h47v14h-47z" fill={INK} /><path d="M-6 -132h11v14h-11z" fill={YELLOW} /></>}
      </g>
      <g {...part(`${who}-head`)}>
        <path d="M-9 -240h20v22h-20z" fill={c.skinDark} />
        {c.bun && <><circle cx="-29" cy="-279" r="14" fill={c.hair} /><path d="M-25 -254C-34 -291 -10 -302 6 -300C25 -298 31 -285 29 -276L-6 -270L-8 -250Z" fill={c.hair} /></>}
        <path d="M-21 -262C-22 -290 -6 -297 8 -296C24 -295 29 -283 28 -271L36 -258L28 -255Q29 -235 12 -233Q-19 -231 -21 -262Z" fill={c.skin} />
        {c.bun
          ? <path d="M-26 -250C-34 -292 -8 -303 8 -301C27 -299 33 -286 29 -277C16 -276 2 -279 -5 -270Q-11 -262 -10 -248Z" fill={c.hair} />
          : <><path d="M-22 -272L-6 -274L-4 -254Q-11 -257 -12 -246Q2 -244 13 -250Q22 -249 28 -252Q30 -231 10 -229Q-23 -229 -22 -272Z" fill={c.hair} /><path d="M-25 -270C-27 -302 -2 -308 9 -305C26 -302 29 -287 28 -278L50 -274Q51 -268 44 -268Z" fill={c.cap} /></>}
        <circle cx="19" cy="-267" r="3" fill={INK} />
        <path d="M-8 -262q-8 1 -6 9q4 6 9 1" fill={c.skinDark} />
      </g>
      {limb(`${who}-near-arm`, c.sleeve, 23)}<circle {...part(`${who}-near-hand`)} r="12" fill={c.skin} />
    </g>
  );

  return (
    <svg viewBox="-298 -440 596 520" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
      {/* Outside: a December day, low light, snow on the spruces. */}
      <path d="M-3000 -2400h6000v2500h-6000z" fill="#cfe0dc" />
      <circle cx="170" cy="-232" r="46" fill="#fff0b3" />
      <g {...part("hills")}><path d="M-1400 -92Q-900 -230 -420 -140T500 -170T1300 -130T2100 -180T3000 -100V60H-1400Z" fill="#a9c4bc" /><path d="M-1400 -60Q-700 -150 -100 -90T900 -110T1900 -90T3000 -70V60H-1400Z" fill="#8bada2" /></g>
      <g {...part("forest")}>{Array.from({ length: 42 }, (_, i) => <Spruce key={i} x={600 + i * 61 + ((i * 37) % 29)} s={0.62 + ((i * 7) % 5) * 0.09} colour={i % 2 ? "#3c6b5b" : "#2f5f4f"} />)}</g>
      <path d="M-3000 -14h6000v600h-6000z" fill="#f4f8f6" />

      <g {...part("world")}>
        <path d="M1405 -5h5400v40h-5400z" fill="#5d716a" /><path d="M1405 14h5400" stroke="#e8efec" strokeWidth="4" strokeDasharray="46 38" />
        <House x={1990} colour="#8f2f1f" /><Spruce x={2190} s={1.25} colour={MID} /><Spruce x={2275} s={0.95} colour={PINE} />
        <path d="M2420 -8v-150" stroke={INK} strokeWidth="7" /><path d="M2362 -212h116l24 27l-24 27h-116z" fill="#1b3a9a" stroke="#fff" strokeWidth="4" /><text x="2424" y="-176" textAnchor="middle" fontSize="27" fill="#fff" className="film-type">Stockholm</text>
        <House x={2680} colour="#c98b2b" /><Spruce x={2600} s={1.1} colour={PINE} /><Spruce x={2900} s={1.35} colour={MID} /><Spruce x={2985} s={1} colour={PINE} /><Spruce x={3180} s={1.2} colour={MID} />
        <path d="M3270 -8V-250M3270 -250q0 -20 22 -20h20" stroke={INK} strokeWidth="7" fill="none" /><path d="M3302 -276h34l8 14h-50z" fill={YELLOW} />

        {/* The shop */}
        <path d="M3400 -8V-372H3900V-8Z" fill="#8f2f1f" /><path d="M3400 -372h500v18h-500z" fill="#fff" /><path d="M3392 -390h516v20h-516z" fill="#f4f8f6" />
        <text x="3650" y="-308" textAnchor="middle" fontSize="44" fill="#fff" className="film-type">{words.shop}</text>
        <path d="M3428 -230h330v150h-330z" fill="#ffe9a6" stroke="#fff" strokeWidth="9" /><path d="M3428 -152h330" stroke="#fff" strokeWidth="6" />
        {[3452, 3492, 3532, 3612, 3652, 3700].map((x, i) => <path key={x} d={`M${x} -156v-${26 + (i % 3) * 9}h26v${26 + (i % 3) * 9}z`} fill={[MID, "#a8321d", "#1b3a9a"][i % 3]} />)}
        <path d="M3806 -230h76v222h-76z" fill={DEEP} stroke="#fff" strokeWidth="8" /><circle cx="3868" cy="-112" r="5" fill={YELLOW} />
        {Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${3408 + i * 48} -268h48l-6 44q-18 14 -36 0z`} fill={i % 2 ? "#fff" : PINE} />)}
        <path d={`M${STEP.x - 74} ${STEP.y + 33}h148v11h-148zM${STEP.x - 58} ${STEP.y + 44}h12v46h-12zM${STEP.x + 46} ${STEP.y + 44}h12v46h-12z`} fill="#8a6238" />

        {/* The warehouse */}
        <path d="M-1400 -2400H1405V-5H-1400Z" fill="#dfe7e2" /><path d="M-1400 -5H1405V600H-1400Z" fill="#b7c5bd" /><path d="M-1400 -5H1405" stroke="#93a69c" strokeWidth="6" />
        {[-1000, -560, 1010, 1150].map((x) => <g key={x}><path d={`M${x} -398h96v74h-96z`} fill="#cfe0dc" stroke="#aebdb5" strokeWidth="7" /><path d={`M${x + 48} -398v74`} stroke="#aebdb5" strokeWidth="5" /></g>)}
        <path d="M-1400 -418H1405" stroke="#aebdb5" strokeWidth="14" /><path d="M1383 -2400h22V-318h-22z" fill={MID} /><path d="M1383 -340h22v26h-22z" fill={YELLOW} />
        <path d="M1240 -5h165v9h-165z" fill={YELLOW} /><path d="M1240 -5l14 9h16l-14 -9zM1280 -5l14 9h16l-14 -9zM1320 -5l14 9h16l-14 -9zM1360 -5l14 9h16l-14 -9z" fill={INK} />
        <Rack from={-920} bays={3} /><Rack from={-236} bays={3} />
        <Rack from={300} bays={2} gap />
        <g transform="translate(566 -140)">
          <g {...part("tag")}>
            <path d="M-66 -10h132v58h-132z" fill={PAPER} stroke={PINE} strokeWidth="5" />
            <text x="-54" y="28" fontSize="19" fill="#51625a" className="film-type">{words.stock}</text>
            <svg x="0" y="-6" width="62" height="50" viewBox="0 0 62 50"><g {...part("count")}><text x="30" y="40" textAnchor="middle" fontSize="42" fill={PINE} className="film-type">48</text><text x="30" y="84" textAnchor="middle" fontSize="42" fill="#a8321d" className="film-type">24</text></g></svg>
          </g>
        </g>
        {/* The packing bench with the printer over it */}
        <path d="M778 -72h270v13h-270z" fill="#a87843" /><path d="M796 -59h15v54h-15zM1014 -59h15v54h-15z" fill="#7d5730" /><path d="M811 -34h203v8h-203z" fill="#7d5730" />
        <path d="M978 -72v-196M850 -268h140" stroke={MID} strokeWidth="10" /><path d="M838 -302h92v38h-92z" fill={INK} /><path d="M850 -268h68v5h-68z" fill="#51625a" /><circle {...part("lamp")} cx="918" cy="-291" r="5" fill={YELLOW} />
        <path d="M994 -72v-32h40v32z" fill={KRAFT[0]} /><circle cx="1014" cy="-116" r="15" fill="none" stroke="#d9b98a" strokeWidth="9" />

        {back("worker", WORKER)}{back("keeper", KEEPER)}
        <Carton moving={part("carton")} words={words} on={part("note-on")} />

        {/* The van */}
        <ellipse {...part("puff")} rx="24" ry="13" fill="#fff" />
        <g {...part("van")}>
          <ellipse cx="215" cy="2" rx="235" ry="9" fill="#071d1733" />
          <g {...part("van-body")}>
            <g {...part("van-door")}><path d="M0 -230h-84v176h84z" fill="#e3eae6" stroke="#b9c7bf" strokeWidth="4" /><path d="M-66 -142h22" stroke={INK} strokeWidth="7" /></g>
            <path d="M0 -224Q0 -240 16 -240H292Q322 -240 341 -214L374 -156L424 -140Q440 -134 440 -116V-52Q440 -38 426 -38H0Z" fill="#fff" />
            <path d="M0 -92H440V-52Q440 -38 426 -38H0Z" fill={PINE} />
            <path d="M298 -216h12q13 0 20 12l27 48h-59z" fill="#a9c9cf" />
            <circle cx="322" cy="-176" r="15" fill="#e0ab86" /><path d="M306 -178q-1 -17 17 -17q15 1 15 14h7l-2 4h-20z" fill="#a8321d" /><path d="M304 -156q3 -14 17 -14q13 1 17 14z" fill="#51625a" />
            <path d="M284 -226V-42" stroke="#c9d3cd" strokeWidth="3" /><path d="M300 -128h20" stroke="#51625a" strokeWidth="6" strokeLinecap="round" />
            <path d="M424 -120h16v22h-16z" fill={YELLOW} /><path d="M0 -120h8v26h-8z" fill="#a8321d" /><path d="M408 -46h40v12h-40z" fill={INK} />
            <text x="28" y="-138" fontSize="58" fill={PINE} className="film-type">Varuflow</text>
          </g>
          {[["wheel-a", 88], ["wheel-b", 352]].map(([name, x]) => <g key={name} transform={`translate(${x} -34)`}><path d="M-46 -4a46 46 0 0 1 92 0z" fill={DEEP} /><g {...part(name as string)}><circle r="36" fill={INK} /><circle r="19" fill="#c9d3cd" /><path d="M0 -16V16M-14 -8L14 8M-14 8L14 -8" stroke="#51625a" strokeWidth="5" /></g></g>)}
        </g>
        {front("worker", WORKER)}{front("keeper", KEEPER)}

        <g {...part("note")}><path d="M-22 0h44v52h-44z" fill={PAPER} /><path d="M-15 12h30M-15 22h30M-15 32h18" stroke={PINE} strokeWidth="4" /></g>
        <g {...part("invoice")}>
          <path d="M-103 -135h226v300h-226z" fill="#cfe3d4" /><path d="M-109 -142h226v300h-226z" fill="#ffe27a" /><path d="M-116 -150h226v300h-226z" fill={PAPER} />
          <text x="-98" y="-112" fontSize="36" fill={PINE} className="film-type">{words.invoice}</text><path d="M-98 -98h190" stroke={PINE} strokeWidth="6" />
          {[-72, -48, -24, 0, 24].map((y, i) => <path key={y} {...part(`row-${i}`)} d={`M-98 ${y}h${[190, 160, 190, 130, 176][i]}`} stroke="#b4c2ba" strokeWidth="7" pathLength={100} strokeDasharray="100" />)}
          <path d="M-98 88h190" stroke={PINE} strokeWidth="6" /><text x="92" y="132" textAnchor="end" fontSize="41" fill={PINE} className="film-type">{words.total}</text>
          <g {...part("stamp")}><path d="M-88 -34h170v64h-170z" fill="#fdfdfbcc" stroke="#a8321d" strokeWidth="8" /><text x="-3" y="18" textAnchor="middle" fontSize="54" fill="#a8321d" className="film-type">{words.paid}</text></g>
        </g>
      </g>
      <g {...part("snow")}>{FLAKES.map((f, i) => <circle key={i} {...part(`flake-${i}`)} r={f.s} fill="#fff" />)}</g>
      <path {...part("sheet")} d="M-3000 -2400h6000v3000h-6000z" fill={PINE} />
    </svg>
  );
}

interface Look { skin: string; skinDark: string; hair: string; cap?: string; top: string; sleeve: string; dark: string; legs: string; legsDark: string; band?: boolean; apron?: string; bun?: boolean }
/* Blue workwear for the warehouse; an apron for the shop. */
const WORKER: Look = { skin: "#e6b48f", skinDark: "#cf9871", hair: "#7a4a26", cap: PINE, top: "#2a4fb4", sleeve: "#23449f", dark: "#1a357f", legs: "#1b3a9a", legsDark: "#142c75", band: true };
const KEEPER: Look = { skin: "#b67b52", skinDark: "#9a6440", hair: "#2a1a14", top: "#f3efe6", sleeve: "#e4dccb", dark: "#cfc5b1", legs: "#4a5a55", legsDark: "#394742", apron: MID, bun: true };

function Spruce({ x, s, colour }: { x: number; s: number; colour: string }) {
  return <g transform={`translate(${x} -8) scale(${s})`}><path d="M-6 0h12v-26h-12z" fill="#5a3f28" /><path d="M-52 -20L0 -96L52 -20ZM-42 -64L0 -134L42 -64ZM-30 -106L0 -172L30 -106Z" fill={colour} /><path d="M-30 -106L0 -172L30 -106Q18 -118 8 -108Q-4 -122 -14 -110ZM-42 -64L-22 -97Q-8 -82 2 -90Q12 -78 24 -94L42 -64Q22 -76 8 -66Q-14 -78 -42 -64ZM-52 -20L-32 -50Q-10 -34 2 -44Q18 -32 34 -46L52 -20Q26 -32 6 -22Q-24 -34 -52 -20Z" fill="#f4f8f6" /></g>;
}
function House({ x, colour }: { x: number; colour: string }) {
  return <g transform={`translate(${x} -8)`}><path d="M-86 0V-104L0 -166L86 -104V0Z" fill={colour} /><path d="M-86 0V-104M86 0V-104" stroke="#fff" strokeWidth="9" /><path d="M44 -196h24v60h-24z" fill="#51625a" /><path d="M-104 -96L0 -174L104 -96" fill="none" stroke="#f4f8f6" strokeWidth="17" strokeLinejoin="round" /><path d="M-58 -78h40v42h-40zM-16 -128h32v26h-32z" fill="#ffe9a6" stroke="#fff" strokeWidth="6" /><path d="M-38 -78v42" stroke="#fff" strokeWidth="4" /><path d="M18 -82h40V0h-40z" fill={PINE} stroke="#fff" strokeWidth="6" /></g>;
}
/** Pallet racking. The bay with a gap is where the yellow carton stands. */
function Rack({ from, bays, gap }: { from: number; bays: number; gap?: boolean }) {
  const W = 172, H = 356, shelves = [-20, -152, -274];
  return (
    <g transform={`translate(${from} 0)`}>
      {Array.from({ length: bays }, (_, b) => shelves.map((y, s) => [0, 1].map((n) => {
        if (gap && b === 1 && s === 1) return null;
        const h = 54 + ((b * 3 + s * 5 + n * 7) % 4) * 11, w = 66 + ((b + s + n) % 3) * 4, x = b * W + 14 + n * 76;
        return <g key={`${b}${s}${n}`}><path d={`M${x} ${y - h}h${w}v${h}h-${w}z`} fill={KRAFT[(b + s * 2 + n) % 3]} /><path d={`M${x + w / 2 - 6} ${y - h}h12v${h / 2.6}h-12z`} fill="#e6cda3" /><path d={`M${x + 9} ${y - 20}h22v11h-22z`} fill="#f7f2e6" /></g>;
      })))}
      {shelves.map((y) => <path key={y} d={`M-6 ${y}h${bays * W + 12}v13h-${bays * W + 12}z`} fill="#d8712c" />)}
      {Array.from({ length: bays + 1 }, (_, b) => <path key={b} d={`M${b * W - 7} -${H}h14v${H - 5}h-14z`} fill={PINE} />)}
    </g>
  );
}
function Carton({ words, moving, on }: { words: Words; moving: object; on: object }) {
  return (
    <g {...moving}>
      <path d="M-41 -33h82v66h-82z" fill={YELLOW} /><path d="M-41 -33h82v7h-82z" fill="#ffe07a" /><path d="M-8 -33h16v24h-16z" fill="#f2b705" />
      <text x="-33" y="11" fontSize="19" fill={INK} className="film-type">{words.coffee}</text><text x="-33" y="26" fontSize="15" fill={INK} className="film-type">{words.pieces}</text>
      <g {...on}><path d="M2 -24h34v42h-34z" fill={PAPER} /><path d="M8 -15h22M8 -7h22M8 1h13" stroke={PINE} strokeWidth="3.5" /></g>
    </g>
  );
}
