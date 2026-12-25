import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const base = process.argv[2] || "http://127.0.0.1:8080";
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}),
});
await mkdir("screenshots", { recursive: true });
let failures = 0;
try {
  for (const [name, width, height, reducedMotion] of [
    ["desktop", 1280, 800, "no-preference"],
    ["tablet", 768, 1024, "no-preference"],
    ["mobile", 390, 844, "no-preference"],
    ["reduced", 1280, 800, "reduce"],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base, { waitUntil: "networkidle" });
    await page.screenshot({ path: `screenshots/motion-${name}-home.png` });
    const nav = page.getByRole("navigation", { name: "On this page" });
    await nav.getByRole("link", { name: "Features" }).click();
    await page.waitForFunction(() =>
      document.querySelector('.section-link[href="#features"]')?.getAttribute("aria-current") === "location",
    );
    await page.waitForFunction(() => {
      const section = document.getElementById("features");
      return section && Math.abs(section.getBoundingClientRect().top - parseFloat(getComputedStyle(section).scrollMarginTop)) < 3;
    });
    await page.screenshot({ path: `screenshots/motion-${name}-features.png` });
    await nav.getByRole("link", { name: "Plans" }).click();
    await page.waitForFunction(() =>
      document.querySelector('.section-link[href="#plans"]')?.getAttribute("aria-current") === "location",
    );
    const result = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      headerVisible: (document.querySelector(".landing-header")?.getBoundingClientRect().top ?? -1) >= 0,
    }));
    console.log(JSON.stringify({ name, ...result, errors }));
    if (result.overflow || !result.headerVisible || errors.length || (reducedMotion === "reduce" && result.scrollBehavior !== "auto")) failures++;
    await page.locator(".landing-header").getByRole("link", { name: "Get started" }).click();
    await page.waitForURL(/\/login/);
    await page.getByRole("heading", { name: "Create your space" }).waitFor();
    await page.waitForFunction(() =>
      !CSS.supports("selector(:active-view-transition)") ||
      !document.documentElement.matches(":active-view-transition"),
    );
    if (name === "desktop" || name === "mobile") {
      await page.screenshot({ path: `screenshots/motion-${name}-start.png` });
    }
    await page.goBack();
    await page.getByRole("navigation", { name: "On this page" }).waitFor();
    if (errors.length) failures++;
    await page.close();
  }
} finally {
  await browser.close();
}
if (failures) process.exitCode = 1;
