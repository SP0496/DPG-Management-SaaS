import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { assets, brand } from "@/config/site";
export const dynamic = "force-static";
export async function GET() {
  const logo = await readFile(process.cwd() + "/public" + assets.logo);
  const room = await readFile(process.cwd() + "/public" + assets.room);
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        alignItems: "center",
        background: "white",
        width: "100%",
        height: "100%",
        padding: 58,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: 575,
          fontSize: 65,
          letterSpacing: -3,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt={brand}
          width={320}
          height={80}
          style={{ marginBottom: 30 }}
          src={"data:image/png;base64," + logo.toString("base64")}
        />
        PG and hostel management software
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        width={510}
        height={510}
        src={"data:image/png;base64," + room.toString("base64")}
      />
    </div>,
    { width: 1200, height: 630 },
  );
}

