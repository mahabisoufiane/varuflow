import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

/** The picture shown when a page is shared: the page's own words on a delivery note with its two copies. */
export async function renderOg(title: string, subtitle: string) {
  const file = (path: string) => readFile(join(process.cwd(), "src", path));
  const [number, text] = await Promise.all([file("fonts/big-shoulders-bold.ttf"), file("fonts/instrument-sans.ttf")]);
  const sheet = { position: "absolute", width: 1056, height: 486, display: "flex" } as const;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#0e3b2d", color: "#10201a" }}>
        <div style={{ ...sheet, top: 96, left: 96, background: "#cfe3d4" }} />
        <div style={{ ...sheet, top: 78, left: 76, background: "#ffe27a" }} />
        <div style={{ ...sheet, top: 60, left: 56, background: "#fdfdfb", flexDirection: "column", padding: 56 }}>
          <div style={{ display: "flex", fontFamily: "Shoulders", fontSize: 44, color: "#0e3b2d", paddingBottom: 14, borderBottom: "6px solid #0e3b2d" }}>Varuflow</div>
          <div style={{ display: "flex", fontFamily: "Shoulders", fontSize: title.length > 30 ? 76 : 100, lineHeight: 0.98, color: "#0e3b2d", marginTop: 34 }}>{title}</div>
          <div style={{ display: "flex", fontFamily: "Instrument", fontSize: 28, lineHeight: 1.4, marginTop: 24 }}>{subtitle}</div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: [{ name: "Shoulders", data: number, weight: 700 }, { name: "Instrument", data: text, weight: 400 }] },
  );
}
