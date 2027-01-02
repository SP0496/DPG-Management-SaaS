import { test, expect } from "@playwright/test";
for (const width of [390, 1440])
  test("local lab " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const metrics = await page.evaluate(async () => {
      let cls = 0,
        lcp = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & {
          hadRecentInput: boolean;
          value: number;
        })[])
          if (!e.hadRecentInput) cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      await new Promise((r) => setTimeout(r, 1000));
      return { width: innerWidth, lcp, cls };
    });
    console.log("Local lab", metrics);
    expect(metrics.lcp).toBeGreaterThan(0);
  });
