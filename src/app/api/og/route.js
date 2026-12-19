import { ImageResponse } from "next/og";
import { buildCoverArt } from "@/lib/cover-art";

// Cover image for articles. It carries no headline: the headline is always
// shown next to it, and Google advises against text in preview images.
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category") || "bank_alert";
  const entity = (searchParams.get("entity") || "Nexura Dispatch").slice(0, 40);
  // Older shared links carry a title instead of a seed
  const seed = searchParams.get("seed") || searchParams.get("title") || entity;
  const isCard = searchParams.get("size") === "card";

  const width = isCard ? 640 : 1200;
  const height = isCard ? 360 : 675;
  const scale = width / 1200;
  const art = `data:image/svg+xml;base64,${Buffer.from(
    buildCoverArt({ category, seed: seed.slice(0, 200) })
  ).toString("base64")}`;

  return new ImageResponse(
    (
      <div style={{ width, height, display: "flex", position: "relative" }}>
        <img
          src={art}
          alt=""
          width={width}
          height={height}
          style={{ position: "absolute", top: 0, left: 0 }}
        />
        <div
          style={{
            position: "absolute",
            left: 36 * scale,
            bottom: 34 * scale,
            display: "flex",
            backgroundColor: "rgba(8,12,20,0.82)",
            color: "#FFFFFF",
            fontSize: 30 * scale,
            padding: `${10 * scale}px ${22 * scale}px`,
            borderRadius: 6 * scale,
          }}
        >
          {entity}
        </div>
      </div>
    ),
    {
      width,
      height,
      headers: {
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    }
  );
}
