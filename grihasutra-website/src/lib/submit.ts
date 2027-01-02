import { createHash } from "node:crypto";
import {
  schemas,
  unavailable,
  type Kind,
  type Result,
  type Submission,
} from "../config/forms";
const attempts = new Map<string, { until: number; n: number }>();
const recent = new Map<string, number>();
const fail = (message: string, status: number) =>
  Response.json({ ok: false, message } satisfies Result, { status });
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const invalid = "Check your details and try again.";
async function read(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) return;
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 16384) {
      await reader.cancel();
      return;
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
export async function submit(req: Request, kind: Kind) {
  const now = Date.now();
  for (const [key, v] of attempts) if (v.until <= now) attempts.delete(key);
  for (const [key, v] of recent) if (v <= now) recent.delete(key);
  const ip = hash(
    (process.env.VERCEL ? req.headers.get("x-vercel-forwarded-for") : null) ||
      "local",
  );
  const bucket = attempts.get(ip) ?? { until: now + 60000, n: 0 };
  attempts.set(ip, bucket);
  if (++bucket.n > 10)
    return fail("Too many requests. Please wait a minute.", 429);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    return fail(invalid, 415);
  const parsed = schemas[kind].safeParse(
    await read(req).catch(() => undefined),
  );
  if (!parsed.success) return fail(invalid, 400);
  const data: Submission = parsed.data;
  delete data.website;
  const url =
    kind === "contact" ? process.env.CONTACT_API_URL : process.env.DEMO_API_URL;
  const token = process.env.FORM_API_TOKEN;
  if (!url || !token || !url.startsWith("https://"))
    return fail(unavailable, 503);
  const body = JSON.stringify(data);
  const key = hash(kind + body);
  if (recent.has(key))
    return fail(
      "This request is already being processed or was recently received. Wait a minute before trying again.",
      409,
    );
  recent.set(key, now + 60000);
  try {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "Idempotency-Key": hash(key + Math.floor(now / 60000)),
      },
      body,
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok && (await response.json())?.ok === true)
      return Response.json({ ok: true } satisfies Result);
  } catch {}
  recent.delete(key);
  return fail("Delivery could not be confirmed. Please try again.", 502);
}
