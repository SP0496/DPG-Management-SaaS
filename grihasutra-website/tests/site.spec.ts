import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { paths, actions } from "../src/config/site";
import { features } from "../src/config/content";
for (const path of [...paths, "/unknown"]) {
  test(
    path + " rendering, links, SEO and accessibility",
    async ({ page }, info) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error" && !m.text().includes("404"))
          errors.push(m.text());
      });
      page.on("response", (r) => {
        if (
          r.status() >= 400 &&
          !(
            path === "/unknown" &&
            r.status() === 404 &&
            r.request().isNavigationRequest()
          )
        )
          errors.push(r.url());
      });
      const res = await page.goto(path);
      expect(res?.status()).toBe(path === "/unknown" ? 404 : 200);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator('meta[name="description"]')).toHaveCount(1);
      if (path !== "/unknown") {
        await expect(page.locator('meta[property="og:image"]')).toHaveCount(1);
        await expect(page.locator('meta[name="twitter:card"]')).toHaveCount(1);
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
          "content",
          /noindex/,
        );
      }
      for (const href of await page
        .locator("a")
        .evaluateAll((links) =>
          links.map((a) => a.getAttribute("href") || ""),
        )) {
        expect([...paths, "#main", "#top"]).toContain(
          href.startsWith("#") ? href : href.split("#")[0],
        );
      }
      if (path === "/features")
        for (const [, id] of features)
          await expect(page.locator("#" + id)).toHaveCount(1);
      if (path === "/")
        for (const [label, href] of Object.values(actions).slice(0, 8))
          await expect(
            page.getByRole("link", { name: label, exact: true }).first(),
          ).toHaveAttribute("href", href);
      for (const width of [1440, 1920, 1280, 1024, 768, 430, 390, 375, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => document.fonts.ready);
        expect
          .soft(
            await page.evaluate(() => document.documentElement.scrollWidth),
            path + " " + width,
          )
          .toBeLessThanOrEqual(width);
        if ([1440, 390].includes(width)) {
          await page.screenshot({ path: info.outputPath(width + ".png") });
          const axe = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze();
          expect
            .soft(
              axe.violations.map((v) => [
                v.id,
                v.nodes.slice(0, 2).map((n) => n.target),
              ]),
            )
            .toEqual([]);
        }
      }
      expect(errors).toEqual([]);
    },
  );
}
test("menu, footer, keyboard, history, anchors and FAQ", async ({ page }) => {
  await page.goto("/");
  await page.setViewportSize({ width: 390, height: 850 });
  const toggle = page.locator(".toggle");
  await toggle.click();
  await page.keyboard.press("Tab");
  await expect(page.locator("nav a").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await toggle.click();
  await page.locator("nav").getByText("Features", { exact: true }).click();
  await expect(page).toHaveURL(/features$/);
  await page.goBack();
  await page.goForward();
  await page.locator("footer").getByText("FAQ", { exact: true }).click();
  const question = page.locator("summary").first();
  await question.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("details[open]")).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("nav").getByText("Home").click();
  await page.locator('a[href="/features#rent"]').first().click();
  await expect(page.locator("#rent")).toBeInViewport();
});
for (const kind of ["contact", "request-demo"])
  test(
    kind + " validation, retry, progress and success",
    async ({ page, request }) => {
      expect((await request.post("/api/" + kind, { data: {} })).status()).toBe(
        400,
      );
      await page.goto("/" + kind);
      const button = page.locator("form button");
      await button.click();
      await expect(page.getByRole("alert").first()).toBeVisible();
      for (const [field, value] of Object.entries({
        name: "Demo User",
        email: "demo@example.com",
        phone: "+91 98765 43210",
        city: "Pune",
        ...(kind === "contact"
          ? { message: "Question" }
          : { business: "Example", properties: "2", beds: "24" }),
      }))
        await page.locator("#" + field).fill(value);
      if (kind === "contact")
        await page.locator("select").selectOption({ index: 1 });
      let count = 0;
      await page.route("**/api/" + kind, async (route) => {
        count++;
        if (count === 1)
          return route.fulfill({
            status: 503,
            json: { ok: false, message: "Temporarily unavailable" },
          });
        await new Promise((r) => setTimeout(r, 500));
        await route.fulfill({ json: { ok: true } });
      });
      await button.click();
      await expect(page.getByText("Temporarily unavailable")).toBeVisible();
      await button.click();
      await expect(button).toBeDisabled();
      await expect(page.getByText("Request received")).toBeVisible();
      expect(count).toBe(2);
    },
  );
test("indexing and static assets", async ({ request }) => {
  for (const path of ["/sitemap.xml", "/robots.txt", "/share.png", "/mark.png"])
    expect((await request.get(path)).ok()).toBeTruthy();
  expect(await (await request.get("/robots.txt")).text()).toContain(
    "Disallow: /",
  );
});

test("official brand artwork and app names", async ({ page, request }) => {
  for (const path of ["/", "/for-owners", "/for-tenants"]) {
    await page.goto(path);
    await expect(page.locator(".logo img")).toHaveCount(2);
    const roles =
      path === "/"
        ? ["Owner", "Tenant"]
        : [path === "/for-owners" ? "Owner" : "Tenant"];
    await expect(page.locator(".product-logo")).toHaveCount(roles.length);
    for (const [i, role] of roles.entries()) {
      const logo = page.locator(".product-logo").nth(i);
      await expect(logo).toHaveAttribute("alt", "GrihaSutra " + role);
      await expect(logo).toHaveAttribute(
        "src",
        new RegExp(role.toLowerCase() + "\\.png"),
      );
      if (path !== "/")
        expect(await page.title()).toContain("GrihaSutra " + role);
    }
    for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const image of await page
        .locator(".logo img, .product-logo")
        .all()) {
        await image.scrollIntoViewIfNeeded();
        await image.evaluate((el: HTMLImageElement) => el.decode());
        const box = await image.boundingBox();
        expect(box).toBeTruthy();
        expect(box!.width / box!.height).toBeCloseTo(4, 1);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      }
    }
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/brand/app-icon.png",
  );
  expect((await request.get("/brand/app-icon.png")).ok()).toBeTruthy();
  expect(await (await request.get("/mark.png")).body()).toEqual(
    await (await request.get("/brand/symbol.png")).body(),
  );
});
