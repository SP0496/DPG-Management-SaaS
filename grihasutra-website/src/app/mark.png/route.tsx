import { readFile } from "node:fs/promises";
import { assets } from "@/config/site";

export const dynamic = "force-static";

export async function GET() {
  const symbol = await readFile(process.cwd() + "/public" + assets.symbol);
  return new Response(symbol, { headers: { "Content-Type": "image/png" } });
}
