import { chromium } from "playwright";

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(process.argv[2]);
  if (process.argv[3] === "next") {
    // A click after hydration proves that the production client bundle executes.
    await page.locator("#consume").click();
  }
  await page.locator('#result[data-ready="true"]').waitFor();
  if (errors.length) throw new Error(errors.join("\n"));
  console.log("CONSUMER_RESULT:" + (await page.locator("#result").textContent()));
} finally {
  await browser.close();
}
