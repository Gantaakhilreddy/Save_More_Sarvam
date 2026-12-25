import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const base = process.argv[2] || "http://127.0.0.1:8080";
const label = process.argv[3] || "dev";
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}),
});
await mkdir("screenshots", { recursive: true });
let failed = false;
try {
  for (const [name, width, height] of [["desktop", 1280, 800], ["mobile", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base, { waitUntil: "networkidle" });
    const visibleText = (await page.locator("body").innerText()).trim().length;
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await page.screenshot({ path: `screenshots/${label}-${name}.png` });
    console.log(JSON.stringify({ label, name, visibleText, overflow, errors }));
    failed ||= !visibleText || overflow || errors.length > 0;
    await page.close();
  }
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
