import { test } from "node:test";
import assert from "node:assert/strict";
import { schemas } from "../src/config/forms";
import { submit } from "../src/lib/submit";
const base = {
  name: " Test   User ",
  email: "test@example.com",
  phone: "98765 43210",
  city: "Pune",
};
const contact = { ...base, topic: "General Enquiry", message: "Hello" };
const demo = { ...base, business: "Example", beds: "45", properties: "2" };
test("normalises names and Indian mobile numbers", () => {
  for (const phone of [
    "+91 98765-43210",
    "09876543210",
    "919876543210",
    "9876543210",
  ]) {
    const data = schemas.contact.parse({ ...contact, phone });
    assert.equal(data.name, "Test User");
    assert.equal(data.phone, "+919876543210");
  }
});
test("rejects empty, whitespace, invalid, spam and oversized fields", () => {
  for (const patch of [
    { name: " " },
    { email: "bad" },
    { phone: "123" },
    { city: "" },
    { website: "bot" },
    { message: " " },
    { topic: "" },
    { message: "a".repeat(2001) },
  ])
    assert.equal(
      schemas.contact.safeParse({ ...contact, ...patch }).success,
      false,
    );
  for (const key of ["properties", "beds"])
    for (const value of ["-1", "0", "1.5", "", "1e4", "10000000"])
      assert.equal(
        schemas["request-demo"].safeParse({ ...demo, [key]: value }).success,
        false,
      );
});
test("delivery requires explicit acknowledgement, limits repeats and handles missing config, failures and timeout", async (t) => {
  const post = (body: object, kind: "request-demo" | "contact" = "contact") =>
    submit(
      new Request("https://example.invalid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      kind,
    );
  delete process.env.CONTACT_API_URL;
  assert.equal((await post({})).status, 400);
  assert.equal((await post(contact)).status, 503);
  process.env.CONTACT_API_URL = process.env.DEMO_API_URL =
    "https://example.invalid";
  process.env.FORM_API_TOKEN = "mock";
  let mode = "fail";
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      if (mode === "timeout") throw new DOMException("timeout", "TimeoutError");
      assert.ok(init.signal);
      return Response.json(
        { ok: mode === "success" },
        { status: mode === "fail" ? 500 : 200 },
      );
    },
  );
  assert.equal((await post(contact)).status, 502);
  mode = "timeout";
  assert.equal((await post(contact)).status, 502);
  mode = "refused";
  assert.equal((await post(contact)).status, 502);
  mode = "success";
  assert.equal((await post(contact)).status, 200);
  assert.equal((await post(contact)).status, 409);
  assert.equal((await post(demo, "request-demo")).status, 200);
  for (let i = 0; i < 2; i++) await post({});
  assert.equal((await post({})).status, 429);
});
