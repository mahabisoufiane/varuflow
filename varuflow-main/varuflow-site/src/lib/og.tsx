import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

/** The picture shown when a page is shared: the page's own words on a delivery note with its two copies. */
export async function renderOg(title: string, subtitle: string) {
  const file = (path: string) => readFile(join(process.cwd(), "src", path));
  const [number, text] = await Promise.all([file("fonts/bricolage-bold.ttf"), file("fonts/bricolage.ttf")]);
  const sheet = { position: "absolute", width: 1056, height: 486, display: "flex" } as const;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#3a45f5", color: "#12153a" }}>
        <div style={{ ...sheet, top: 96, left: 96, background: "#ffc0d8" }} />
        <div style={{ ...sheet, top: 78, left: 76, background: "#ffc933" }} />
        <div style={{ ...sheet, top: 60, left: 56, background: "#fdfdfb", flexDirection: "column", padding: 56 }}>
          <div style={{ display: "flex", fontFamily: "Bricolage", fontSize: 44, color: "#171c4e", paddingBottom: 14, borderBottom: "6px solid #171c4e" }}>Varuflow</div>
          <div style={{ display: "flex", fontFamily: "Bricolage", fontSize: title.length > 30 ? 62 : 82, lineHeight: 0.98, color: "#171c4e", marginTop: 34 }}>{title}</div>
          <div style={{ display: "flex", fontFamily: "Bricolage", fontSize: 28, lineHeight: 1.4, marginTop: 24 }}>{subtitle}</div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: [{ name: "Bricolage", data: number, weight: 700 }, { name: "Bricolage", data: text, weight: 400 }] },
  );
}
