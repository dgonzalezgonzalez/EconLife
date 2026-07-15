import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

test("browser smoke: control household, use city economy, save and reload", async () => {
  const server = createStaticServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const errors = [];
  const failedRequests = [];
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", error => errors.push(error.message));
  page.on("requestfailed", request => failedRequests.push(`${request.method()} ${request.url()}`));

  try {
    const started = performance.now();
    await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: "networkidle" });
    const loadMs = performance.now() - started;
    assert.ok(loadMs < 2500, `load took ${Math.round(loadMs)}ms`);
    await mkdir(join(process.cwd(), "tests", "artifacts"), { recursive: true });

    const canvas = page.locator("#world");
    await assert.doesNotReject(canvas.waitFor({ state: "visible" }));
    const pixels = await canvas.screenshot({ path: join(process.cwd(), "tests", "artifacts", "desktop-home.png") });
    assert.ok(pixels.length > 5000, "canvas screenshot should contain rendered pixels");

    await page.getByRole("button", { name: "3x" }).click();
    await clickWorld(page, 810, 175);
    await page.getByRole("button", { name: "Do it" }).click();
    await page.getByRole("button", { name: /Sam/ }).click();
    await clickWorld(page, 795, 405);
    await page.getByRole("button", { name: "Do it" }).click();
    await page.waitForTimeout(5000);
    await page.getByTitle("Save game").click();
    const parallelState = await page.evaluate(() => JSON.parse(localStorage.getItem("econlife.save.v2")).game);
    const alex = parallelState.characters.find(person => person.id === "alex");
    const sam = parallelState.characters.find(person => person.id === "sam");
    assert.equal(alex.queue.length, 0, "Alex sleep should complete while Sam is selected");
    assert.equal(sam.queue.length, 0, "Sam study should complete independently");
    assert.ok(alex.needs.energy > 90, "sleep should restore Alex energy");
    assert.ok(sam.skill > 1.08, "Sam should gain skill while Alex action also progresses");

    await page.getByRole("button", { name: /Sam/ }).click();
    await page.getByRole("button", { name: /City map/ }).click();
    await assert.doesNotReject(page.getByRole("heading", { name: "Bellweather" }).waitFor());
    await page.getByRole("button", { name: "3x" }).click();

    await clickWorld(page, 482, 152);
    await page.getByRole("button", { name: "Do it" }).click();
    await assert.doesNotReject(page.getByRole("heading", { name: "Daily Grind" }).waitFor({ timeout: 6000 }));

    await clickWorld(page, 745, 190);
    await page.getByRole("button", { name: "Do it" }).click();
    await assert.doesNotReject(page.getByText("Daily Grind", { exact: true }).first().waitFor({ timeout: 6000 }));

    await clickWorld(page, 745, 400);
    await page.getByRole("button", { name: "Do it" }).click();
    await assert.doesNotReject(page.getByText(/finished a shift/).waitFor({ timeout: 7000 }));

    await page.getByRole("button", { name: /City map/ }).click();
    await clickWorld(page, 205, 182);
    await page.getByRole("button", { name: "Do it" }).click();
    await assert.doesNotReject(page.getByRole("heading", { name: "Harvest Market" }).waitFor({ timeout: 6000 }));
    await clickWorld(page, 460, 260);
    await page.getByRole("button", { name: "Do it" }).click();
    await assert.doesNotReject(page.getByText(/finished buy groceries/i).waitFor({ timeout: 6000 }));

    await page.getByTitle("Save game").click();
    await page.reload({ waitUntil: "networkidle" });
    assert.match(await page.locator(".portrait.active").innerText(), /Sam/);
    assert.equal(await page.getByRole("heading", { name: "Harvest Market" }).count(), 1);
    await page.getByRole("button", { name: "Economy" }).click();
    await assert.doesNotReject(page.getByText("GDP today").waitFor());
    await page.getByRole("button", { name: "News" }).click();
    await assert.doesNotReject(page.getByText(/finished a shift/).waitFor());

    const accessibility = await new AxeBuilder({ page }).analyze();
    const serious = accessibility.violations.filter(item => ["serious", "critical"].includes(item.impact));
    assert.deepEqual(serious.flatMap(item => item.nodes.map(node => ({ id: item.id, target: node.target, summary: node.failureSummary }))), []);
    assert.deepEqual(errors, []);
    assert.deepEqual(failedRequests, []);

    await page.screenshot({ path: join(process.cwd(), "tests", "artifacts", "desktop-city.png"), fullPage: true });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.reload({ waitUntil: "networkidle" });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, `mobile horizontal overflow: ${overflow}px`);
    await page.screenshot({ path: join(process.cwd(), "tests", "artifacts", "mobile.png"), fullPage: true });
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

async function clickWorld(page, worldX, worldY) {
  const box = await page.locator("#world").boundingBox();
  assert.ok(box, "world canvas must have a bounding box");
  await page.mouse.click(box.x + worldX / 1000 * box.width, box.y + worldY / 620 * box.height);
}

function createStaticServer() {
  const types = new Map([[".html", "text/html"], [".css", "text/css"], [".js", "text/javascript"]]);
  return createServer(async (request, response) => {
    const rawPath = request.url === "/" ? "/index.html" : request.url.split("?")[0];
    const safePath = rawPath.replace(/^\/+/, "").replace(/\.\./g, "");
    try {
      const file = await readFile(join(process.cwd(), safePath));
      response.writeHead(200, { "Content-Type": types.get(extname(safePath)) ?? "text/plain" });
      response.end(file);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });
}
