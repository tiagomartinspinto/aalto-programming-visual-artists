import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadCourseData } from "./course-data-loader.mjs";
import { livePath, liveYear, publishedFiles, relative, root } from "./live-site.mjs";
import { startStaticServer } from "./static-server.mjs";

// Tests the built site in _site/, exactly as visitors get it, or the site at
// PVA_SITE_URL when that is set.
const explicitSiteUrl = process.env.PVA_SITE_URL;
const viewports = [{ width: 1280, height: 800 }, { width: 820, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 700 }];

async function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    console.error("Playwright is required for this smoke test. Install it with `npm install --save-dev playwright`.");
    process.exit(1);
  }
}

const liveSite = {
  year: liveYear,
  urlPath: `/years/${liveYear}/`,
  yearPath: livePath,
  data: loadCourseData(path.join(livePath, "course-data.js")),
};

// A sketch "animates" here if it defines draw(), does not immediately stop
// its own loop, and changes state on its own each frame (frameCount, or a
// "+=" accumulation not derived from the pointer position) rather than only
// redrawing in response to mouse movement the headless test never sends.
function findAnimatedSketch(yearInfo) {
  for (const sketch of yearInfo.data.sketches || []) {
    const sketchJsPath = path.join(yearInfo.yearPath, "web", sketch.id, "sketch.js");
    if (!existsSync(sketchJsPath)) continue;
    const source = readFileSync(sketchJsPath, "utf8");
    if (!/function\s+draw\s*\(/.test(source) || /\bnoLoop\s*\(/.test(source)) continue;
    const usesFrameCount = /frameCount/.test(source);
    const hasSelfDrivenIncrement = /[\w$.]+\s*\+=\s*(?![^;\n]*\bmouse[XY]\b)[^;\n]+;/.test(source);
    if (usesFrameCount || hasSelfDrivenIncrement) return sketch;
  }
  return null;
}

// --- Small assertion helpers --------------------------------------------------

async function expectCount(page, selector, expected, label) {
  const count = await page.locator(selector).count();
  if (count !== expected) throw new Error(`${label} expected exactly ${expected}, found ${count}`);
}

async function expectNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  if (overflow.documentWidth > overflow.viewport + 1 || overflow.bodyWidth > overflow.viewport + 1) {
    throw new Error(`${label} has horizontal overflow: viewport ${overflow.viewport}, document ${overflow.documentWidth}, body ${overflow.bodyWidth}`);
  }
}

async function expectCanvasChanges(locator, label) {
  const handle = await locator.elementHandle({ timeout: 10000 });
  const changed = await handle.evaluate(async (canvas) => {
    const context = canvas.getContext("2d");
    if (!context) return false;
    const sample = () => canvas.toDataURL("image/png");
    const before = sample();
    await new Promise((resolve) => setTimeout(resolve, 700));
    return before !== sample();
  });
  if (!changed) throw new Error(`${label} did not visibly animate`);
}

let server = null;
const baseUrl = explicitSiteUrl || (server = await startStaticServer({ rootDir: path.join(root, "_site"), preferredPort: 8124 })).url;

function site(urlPath) {
  return new URL(urlPath.replace(/^\//, ""), baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
}

// --- Page-level checks ---------------------------------------------------

// Every public page opens without errors or sideways scrolling, at desktop,
// tablet, phone and very narrow widths, and has one main heading.
async function checkEveryPage(browser) {
  const pages = publishedFiles().map(relative).filter((name) => name.endsWith(".html"))
    // The old year address only forwards to the home page and is checked below.
    .filter((name) => name !== `years/${liveYear}/index.html`)
    .map((name) => name.replace(/(^|\/)index\.html$/, "$1"));

  await Promise.all(viewports.map(async (viewport) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const problems = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      // p5.js asks for motion sensors, which the preview sandbox refuses.
      if (message.type() === "error" && !message.text().includes("accelerometer")) problems.push(message.text());
    });
    try {
      for (const name of pages) {
        const label = `/${name} at ${viewport.width}px`;
        await page.goto(site(name), { waitUntil: "load" });
        await expectCount(page, "h1", 1, `${label} main headings`);
        await expectNoHorizontalOverflow(page, label);
        if (problems.length) throw new Error(`${label} reported: ${problems.join(" | ")}`);
      }
    } finally {
      await context.close();
    }
  }));
}

async function checkHome(browser) {
  const { sessions, sketches } = liveSite.data;

  // The course list is in the HTML, so it also works without JavaScript.
  const noJs = await browser.newContext({ javaScriptEnabled: false });
  const plain = await noJs.newPage();
  await plain.goto(site("/"), { waitUntil: "domcontentloaded" });
  await expectCount(plain, ".session-row", sessions.length, "home sessions without JavaScript");
  await expectCount(plain, ".sketch-wall li", sketches.length, "home sketches without JavaScript");
  expectEqual(await plain.locator("#pause-sketches").isVisible(), false, "pause button without JavaScript");
  await noJs.close();

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(site("/"), { waitUntil: "load" });

  // The hero sketch follows its boxed numbers.
  const drawing = () => page.locator("#live-sketch").evaluate((canvas) => canvas.toDataURL());
  const changes = async (label, action) => {
    const before = await drawing();
    await action();
    if (before === await drawing()) throw new Error(`home sketch did not change after ${label}`);
  };
  const size = page.locator('.live-code input[name="size"]');
  await changes("typing", () => size.fill("90"));
  await changes("a decimal comma", () => page.locator('.live-code input[name="scale"]').fill("0,4"));
  await changes("an arrow key", () => size.press("ArrowUp"));
  expectEqual(await size.inputValue(), "91", "home sketch arrow key");
  await changes("a drag", async () => {
    const box = await page.locator('.live-code input[name="red"]').boundingBox();
    await page.mouse.move(box.x + 8, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 8, { steps: 3 });
    await page.mouse.up();
  });
  await changes("a click", () => page.locator("#live-sketch").click());
  await context.close();
}

// Previews move on their own, the drawn pointer reaches sketches that wait for
// the mouse, and one button pauses and resumes them all.
async function checkPreviews(browser) {
  const animated = findAnimatedSketch(liveSite);
  const mouseDriven = liveSite.data.sketches.find((sketch) => sketch.demo === "move");
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const frameOf = (sketch) => page.locator(`.sketch-frame[src*="/${sketch.id}/"]`);
  const canvasOf = (sketch) => page.frameLocator(`.sketch-frame[src*="/${sketch.id}/"]`).locator("canvas");
  for (const sketch of [animated, mouseDriven].filter(Boolean)) {
    await page.goto(site(`${liveSite.urlPath}sessions/${sketch.session}/`), { waitUntil: "load" });
    expectEqual(await frameOf(sketch).getAttribute("sandbox"), "allow-scripts", `${sketch.title} preview sandbox`);
    await frameOf(sketch).scrollIntoViewIfNeeded();
    await expectCanvasChanges(canvasOf(sketch), `${sketch.title} preview`);
    const sample = () => canvasOf(sketch).evaluate((canvas) => canvas.toDataURL());
    await page.locator("#pause-sketches").click();
    await page.waitForTimeout(200);
    const paused = await sample();
    await page.waitForTimeout(500);
    if (paused !== await sample()) throw new Error(`${sketch.title} preview kept moving after Pause sketches`);
    await page.locator("#pause-sketches").click();
    await expectCanvasChanges(canvasOf(sketch), `${sketch.title} preview after Play sketches`);
  }
  await context.close();

  // With reduced motion, previews wait for Play.
  if (!animated) return;
  const calm = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const calmPage = await calm.newPage();
  await calmPage.goto(site(`${liveSite.urlPath}sessions/${animated.session}/`), { waitUntil: "load" });
  await calmPage.locator(`.sketch-frame[src*="/${animated.id}/"]`).scrollIntoViewIfNeeded();
  const canvas = calmPage.frameLocator(`.sketch-frame[src*="/${animated.id}/"]`).locator("canvas");
  await canvas.waitFor();
  await calmPage.waitForTimeout(1000);
  const sample = () => canvas.evaluate((element) => element.toDataURL());
  const before = await sample();
  await calmPage.waitForTimeout(500);
  if (before !== await sample()) throw new Error("previews move although the visitor asked for reduced motion");
  expectEqual(await calmPage.locator("#pause-sketches").textContent(), "Play sketches", "reduced-motion button label");
  await calmPage.locator("#pause-sketches").click();
  await expectCanvasChanges(canvas, "preview after Play sketches with reduced motion");
  await calm.close();
}

async function checkAddresses(page) {
  // The old year page forwards to the home page.
  await page.goto(site(liveSite.urlPath), { waitUntil: "load" });
  await page.waitForURL(site("/"), { timeout: 5000 });

  // Older years, docs and tools are not public.
  for (const name of ["archive/2024-2026/index.html", "years/2025-2026/", "years/2024-2025/", "README.md", "tools/check-site.mjs"]) {
    const response = await page.goto(site(name));
    expectEqual(response.status(), 404, `status of /${name}`);
  }
  await page.locator("main a.button").click();
  await page.waitForSelector(".hero");
}

// Every sketch listed for a year should load and run cleanly in the Lab, not
// only the default one - this is what actually gets exercised when a session
// page links "Edit <sketch> in the Lab" for a sketch that isn't the default.
async function checkAllLabSketchesLoad(page, labYear) {
  for (const sketch of labYear.data.sketches || []) {
    await page.goto(site(`${labYear.urlPath}web/lab.html?sketch=${sketch.id}`), { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 10000 });
    const statusText = (await page.locator("#status").textContent()) || "";
    if (statusText.includes("Error") || !statusText.includes("running")) {
      throw new Error(`${labYear.year} Lab sketch "${sketch.id}" did not load and run cleanly: "${statusText}"`);
    }
  }
}

// --- Shared Lab behaviour, checked in every year that has a Lab -------------

async function openLab(page, yearInfo, sketchId) {
  await page.goto(site(`${yearInfo.urlPath}web/lab.html?sketch=${sketchId}`), { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#code:not([readonly])", { timeout: 10000 });
}

function expectEqual(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

async function runLabCode(page, source) {
  await page.locator("#code").fill(source);
  await page.locator("#run-button").click();
  await page.waitForSelector("#preview canvas", { timeout: 10000 });
}

const eventCallbacks = [
  "mousePressed", "mouseReleased", "mouseClicked", "doubleClicked", "mouseMoved", "mouseDragged", "mouseWheel",
  "keyPressed", "keyReleased", "keyTyped", "touchStarted", "touchMoved", "touchEnded", "windowResized",
];

// Records which callbacks p5 called, and whether p5 ever saw input state.
const recordingSketch = [
  "window.labSeen = new Set(); window.labState = false;",
  "function setup() { createCanvas(200, 200); }",
  "function draw() { if (mouseIsPressed || keyIsPressed) window.labState = true; }",
  ...eventCallbacks.map((name) => `function ${name}() { window.labSeen.add("${name}"); }`),
].join("\n");

const seenCallbacks = (page) => page.evaluate(() => [...window.labSeen].sort());

async function useSketch(page) {
  const box = await page.locator("#preview canvas").boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x - 20, y - 20);
  await page.mouse.move(x, y, { steps: 3 });
  await page.mouse.down();
  await page.waitForTimeout(100);
  await page.mouse.move(x + 20, y + 20, { steps: 3 });
  await page.mouse.up();
  await page.mouse.dblclick(x, y);
  await page.mouse.wheel(0, 20);
  await page.keyboard.press("a", { delay: 100 });
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 30, y: y + 30 }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touch.detach();
}

async function checkLabCallbacks(page, yearInfo, sketchId) {
  const { year } = yearInfo;
  await openLab(page, yearInfo, sketchId);
  await runLabCode(page, recordingSketch);
  await useSketch(page);
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.waitForTimeout(300);
  expectEqual(await seenCallbacks(page), [...eventCallbacks].sort(), `${year} Lab p5 event callbacks`);
  await page.setViewportSize({ width: 1280, height: 800 });

  for (const name of ["mouseReleased", "keyReleased", "mouseWheel", "windowResized"]) {
    await runLabCode(page, `function setup() { createCanvas(200, 200); }\nfunction ${name}() { throw new Error("Smoke ${name}"); }`);
    await useSketch(page);
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.waitForTimeout(300);
    const text = await page.locator("#status").textContent();
    if (text !== `Error in ${name}(): Smoke ${name}`) throw new Error(`${year} Lab did not report an error in ${name}(): "${text}"`);
    await page.setViewportSize({ width: 1280, height: 800 });
  }
}

// Code from AI tools and web pages: names that must not clash with the Lab's
// own, sliders, late errors, and pastes that are not a p5.js sketch.
async function checkLabPastedCode(page, yearInfo, sketchId) {
  const { year } = yearInfo;
  const status = page.locator("#status");
  await openLab(page, yearInfo, sketchId);
  await runLabCode(page, "let p;\nlet runState = 1;\nfunction setup() { createCanvas(200, 200); p = createVector(9, 9); }\nfunction draw() { circle(p.x, p.y, 9); }");
  if (!(await status.textContent()).startsWith("Your sketch is running.")) throw new Error(`${year} Lab: a variable named p stops the sketch`);

  await runLabCode(page, "function setup() { createCanvas(200, 200); createSlider(0, 9, 1).position(10, 10); }");
  const canvas = await page.locator("#preview canvas").boundingBox();
  const slider = await page.locator('input[type="range"]').boundingBox();
  if (slider.x < canvas.x || slider.y < canvas.y) throw new Error(`${year} Lab: a slider is placed outside the sketch`);

  const messages = [
    ["async function setup() { createCanvas(200, 200); await null; missing(); }", "Error in setup(): missing is not defined"],
    ["```javascript\nfunction setup() {}\n```", "``` marks"],
    ["<!DOCTYPE html>\n<html></html>", "web page (HTML)"],
    ["void setup() {\n  size(200, 200);\n}", "Processing code"],
    ["function setup() { createCanvas(200, 200); loadImage('https://example.com/a.png'); }", "cannot load files from other websites"],
  ];
  for (const [source, expected] of messages) {
    await page.locator("#code").fill(source);
    await page.locator("#run-button").click();
    await page.waitForTimeout(200);
    const text = await status.textContent();
    if (!text.includes(expected)) throw new Error(`${year} Lab message for pasted code: expected "${expected}", got "${text}"`);
  }
}

async function checkLabInputIsolation(page, yearInfo, sketchId) {
  const { year } = yearInfo;
  await openLab(page, yearInfo, sketchId);
  await runLabCode(page, recordingSketch);
  const expectNoInput = async (label) => {
    await page.waitForTimeout(100);
    expectEqual(await seenCallbacks(page), [], `${year} Lab ${label} reached the sketch`);
    expectEqual(await page.evaluate(() => window.labState), false, `${year} Lab ${label} changed mouseIsPressed or keyIsPressed`);
  };
  const typeAtEnd = async (text) => {
    await page.locator("#code").click();
    await page.locator("#code").evaluate((editor) => editor.setSelectionRange(editor.value.length, editor.value.length));
    await page.keyboard.type(text, { delay: 50 });
  };

  await typeAtEnd("\n// itgb");
  await page.mouse.wheel(0, 20);
  await page.locator("#code").dblclick();
  await page.locator("#sketch-select").focus();
  await page.keyboard.press("Shift");
  await expectNoInput("editor and picker input");

  // Each Run starts a fresh recording.
  await page.locator("#run-button").click();
  await expectNoInput("clicking Run");
  await page.locator("#run-button").press("Enter");
  await expectNoInput("pressing Enter on Run");

  // A drag that starts in the editor and ends over the sketch.
  const editor = await page.locator("#code").boundingBox();
  const canvas = await page.locator("#preview canvas").boundingBox();
  await page.mouse.move(editor.x + 20, editor.y + 20);
  await page.mouse.down();
  await page.mouse.move(editor.x + 40, editor.y + 40);
  await page.evaluate(() => window.labSeen.clear());
  await page.mouse.move(canvas.x + 20, canvas.y + 20);
  await page.mouse.move(canvas.x + 40, canvas.y + 40, { steps: 3 });
  await page.mouse.up();
  await expectNoInput("a drag from the editor");

  // Clicking the preview moves the keyboard from the editor to the sketch.
  await runLabCode(page, `${recordingSketch}\nfunction mousePressed() { window.labSeen.add("mousePressed"); return false; }`);
  await page.locator("#code").click();
  const before = await page.locator("#code").inputValue();
  await page.locator("#preview canvas").click();
  await page.keyboard.press("t");
  expectEqual((await seenCallbacks(page)).includes("keyPressed"), true, `${year} Lab key after clicking the preview`);
  expectEqual(await page.locator("#code").inputValue(), before, `${year} Lab key after clicking the preview typed into the editor`);
  // A key held while focus leaves the sketch is still released.
  await page.keyboard.down("a");
  await page.evaluate(() => window.labSeen.clear());
  await page.locator("#code").focus();
  await page.keyboard.up("a");
  await page.waitForTimeout(100);
  expectEqual(await page.evaluate(() => window.labSeen.has("keyReleased")), true, `${year} Lab held key release`);
}

async function checkLabSavedEdits(context, yearInfo, sketchId, otherId) {
  const { year } = yearInfo;
  const page = await context.newPage();
  let acceptDialog = false;
  page.on("dialog", (dialog) => (acceptDialog ? dialog.accept() : dialog.dismiss()));
  const code = page.locator("#code");
  const edited = "function setup() { createCanvas(100, 100); }\n// my version";

  await openLab(page, yearInfo, sketchId);
  const course = await code.inputValue();
  await code.fill(edited);
  await page.locator("#sketch-select").selectOption(otherId);
  await page.waitForSelector("#code:not([readonly])");
  if ((await code.inputValue()) === edited) throw new Error(`${year} Lab showed one sketch's edits in another`);
  await page.locator("#sketch-select").selectOption(sketchId);
  await page.waitForSelector("#code:not([readonly])");
  expectEqual(await code.inputValue(), edited, `${year} Lab edits after switching sketches`);

  await openLab(page, yearInfo, sketchId);
  expectEqual(await code.inputValue(), edited, `${year} Lab edits after reload`);
  expectEqual(await page.locator("#preview canvas").count(), 0, `${year} Lab must not run saved edits on its own`);
  await page.locator("#run-button").click();
  await page.waitForSelector("#preview canvas");

  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#download-button").click()]);
  expectEqual(download.suggestedFilename(), `${year}-${sketchId}.js`, `${year} Lab download name`);
  expectEqual(readFileSync(await download.path(), "utf8"), edited, `${year} Lab download content`);

  await page.locator("#reset-button").click();
  expectEqual(await code.inputValue(), edited, `${year} Lab cancelled Reset`);
  acceptDialog = true;
  await page.locator("#reset-button").click();
  expectEqual(await code.inputValue(), course, `${year} Lab Reset to course version`);
  await openLab(page, yearInfo, sketchId);
  expectEqual(await code.inputValue(), course, `${year} Lab course version after Reset and reload`);
  expectEqual(await page.evaluate(() => localStorage.length), 0, `${year} Lab storage after Reset`);
  await page.close();
}

async function checkLabWithoutStorage(browser, yearInfo, sketchId, otherId) {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new Error("blocked"); };
  });
  const page = await context.newPage();
  try {
    await openLab(page, yearInfo, sketchId);
    await page.locator("#code").fill("// unsaved version");
    if (!(await page.locator("#status").textContent()).includes("not saving your edits")) {
      throw new Error(`${yearInfo.year} Lab did not warn that edits cannot be saved`);
    }
    await page.locator("#sketch-select").selectOption(otherId);
    await page.waitForSelector("#code:not([readonly])");
    await page.locator("#sketch-select").selectOption(sketchId);
    await page.waitForSelector("#code:not([readonly])");
    expectEqual(await page.locator("#code").inputValue(), "// unsaved version", `${yearInfo.year} Lab edits without storage`);
  } finally {
    await context.close();
  }
}

async function checkLabLayoutAndText(page, yearInfo) {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const sketch of yearInfo.data.sketches || []) {
    await openLab(page, yearInfo, sketch.id);
    await expectNoHorizontalOverflow(page, `${yearInfo.year} Lab "${sketch.id}" at 320px`);
    const meta = await page.locator("#sketch-meta").textContent();
    const session = `Session ${Number(sketch.session.replace("session-", ""))}. `;
    if (!meta.startsWith(session) || !/^[A-Z]/.test(meta.slice(session.length))) {
      throw new Error(`${yearInfo.year} Lab description should start with a capital letter: "${meta}"`);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

async function checkLab(browser, yearInfo) {
  const [first, second] = yearInfo.data.sketches || [];
  if (!second) return;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, acceptDownloads: true });
  try {
    const page = await context.newPage();
    await checkLabLayoutAndText(page, yearInfo);
    await checkLabCallbacks(page, yearInfo, first.id);
    await page.evaluate(() => localStorage.clear());
    await checkLabInputIsolation(page, yearInfo, first.id);
    await checkLabPastedCode(page, yearInfo, first.id);
    await page.evaluate(() => localStorage.clear());
    await page.close();
    await checkLabSavedEdits(context, yearInfo, first.id, second.id);
  } finally {
    await context.close();
  }
  await checkLabWithoutStorage(browser, yearInfo, first.id, second.id);
}

// --- Historical regression test ----------------------------------------------
// Pinned to one known year/sketch, not the generic discovery above: this
// guards a specific past bug where circleSize/squareSize were declared
// `const` in the p5.js sketch while the worksheet instructed students to
// reassign them (e.g. `circleSize = map(mouseX, 0, width, 10, 120);`),
// which threw "Assignment to constant variable." on every animation frame.
// Future years are not required to reproduce this exact scenario; if this
// fixture is ever removed, the check quietly skips instead of failing.
async function checkMouseShapesReassignmentRegression(browser) {
  const year = "2026-2027";
  const yearPath = path.join(root, "years", year);
  if (!existsSync(path.join(yearPath, "web", "lab.html")) || !existsSync(path.join(yearPath, "web", "mouse-shapes", "sketch.js"))) {
    return;
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(site(`/years/${year}/web/lab.html?sketch=mouse-shapes`), { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 10000 });
    const code = page.locator("#code");
    await code.fill(`${await code.inputValue()}\nfunction draw() { circleSize = map(mouseX, 0, width, 10, 120); background(220); }`);
    await page.locator("#run-button").click();
    await page.waitForTimeout(500);
    const status = (await page.locator("#status").textContent()) || "";
    if (status.includes("constant variable") || !status.includes("Your sketch is running")) {
      throw new Error(`${year} mouse-shapes Lab regression: reassigning circleSize inside draw() did not run cleanly: "${status}"`);
    }
  } finally {
    await context.close();
  }
}

// Pinned to 2026-2027's Bouncing Ball Color: guards against the same mistake
// class as the historical Mouse Shapes bug (a mutable value the worksheet
// reassigns declared `const` instead of `let`). speedX/speedY/ballColor are
// exactly the values Session 03's worksheet and debugging moment ask
// students to reassign inside draw()/mousePressed(). Skips quietly if this
// fixture is ever removed in a future year.
async function checkBouncingBallStateRegression(browser) {
  const year = "2026-2027";
  const yearPath = path.join(root, "years", year);
  if (!existsSync(path.join(yearPath, "web", "lab.html")) || !existsSync(path.join(yearPath, "web", "bouncing-ball", "sketch.js"))) {
    return;
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(site(`/years/${year}/web/lab.html?sketch=bouncing-ball`), { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 10000 });
    const code = page.locator("#code");
    await code.fill(`${await code.inputValue()}\nfunction mousePressed() { speedX *= -1; speedY *= -1; ballColor = color(0, 200, 0); }`);
    await page.locator("#run-button").click();
    await page.waitForTimeout(500);
    const status = (await page.locator("#status").textContent()) || "";
    if (status.includes("constant variable") || !status.includes("Your sketch is running")) {
      throw new Error(`${year} bouncing-ball Lab regression: reassigning speedX/speedY/ballColor did not run cleanly: "${status}"`);
    }
  } finally {
    await context.close();
  }
}

// Pinned to 2026-2027's Recursive Tree: guards against unbounded recursive
// blowup if a student pushes the branch-length multiplier close to 1 (the
// worksheet suggests a safe 0.5-0.85 range, but nothing stops a curious
// edit past it). Because base-case termination only depends on length
// shrinking below a threshold, a multiplier near 1 can take dozens of
// levels to terminate by length alone, and with two recursive calls per
// level that is an intractable number of draw calls - branch() must also
// carry a call-count safety net independent of the length check, or this
// hangs the tab. The check itself is timeout-guarded so a real regression
// fails clearly instead of hanging the test suite. Skips quietly if this
// fixture is ever removed in a future year.
async function checkRecursiveTreeSafetyNet(browser) {
  const year = "2026-2027";
  const yearPath = path.join(root, "years", year);
  if (!existsSync(path.join(yearPath, "web", "lab.html")) || !existsSync(path.join(yearPath, "web", "recursive-tree", "sketch.js"))) {
    return;
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(site(`/years/${year}/web/lab.html?sketch=recursive-tree`), { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 10000 });
    const code = page.locator("#code");
    const aggressive = (await code.inputValue()).replace(/length \* 0\.67/g, "length * 0.97");
    await code.fill(aggressive);
    await page.locator("#run-button").click();
    await page.waitForTimeout(1500);
    await withTimeout(
      page.evaluate(() => document.title.length >= 0),
      5000,
      `${year} recursive-tree Lab regression: page became unresponsive with an aggressive branch multiplier (safety net missing?)`
    );
  } finally {
    await context.close();
  }
}

// Pinned to 2026-2027's Particles Follow: guards against unbounded particle
// growth if a student increases emission (e.g. pushing several particles
// per frame instead of one, a natural extension of the worksheet's emission
// step) combined with a slower fade rate. Particle creation must stay
// gated by MAX_PARTICLES regardless of how many push() calls a frame makes,
// or an aggressive edit can grow the array and the draw cost per frame
// without bound. Timeout-guarded so a real regression fails clearly instead
// of hanging the test suite. Skips quietly if this fixture is ever removed.
async function checkParticlesFollowSafetyNet(browser) {
  const year = "2026-2027";
  const yearPath = path.join(root, "years", year);
  if (!existsSync(path.join(yearPath, "web", "lab.html")) || !existsSync(path.join(yearPath, "web", "particles-follow", "sketch.js"))) {
    return;
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(site(`/years/${year}/web/lab.html?sketch=particles-follow`), { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 10000 });
    const code = page.locator("#code");
    const aggressive = (await code.inputValue())
      .replace("this.life -= 3;", "this.life -= 0.01;")
      .replace(
        "  if (particles.length < MAX_PARTICLES) {\n    particles.push(new Particle(mouseX, mouseY));\n  }",
        "  for (let n = 0; n < 20; n++) {\n    if (particles.length < MAX_PARTICLES) {\n      particles.push(new Particle(mouseX, mouseY));\n    }\n  }"
      );
    await code.fill(aggressive);
    await page.locator("#run-button").click();
    await page.mouse.move(300, 200);
    await page.waitForTimeout(2000);
    await withTimeout(
      page.evaluate(() => document.title.length >= 0),
      5000,
      `${year} particles-follow Lab regression: page became unresponsive with aggressive emission and a slow fade rate (MAX_PARTICLES gate missing?)`
    );
  } finally {
    await context.close();
  }
}

async function checkLabErrors(browser) {
  const page = await browser.newPage();
  // Reset to course version asks before deleting edits.
  page.on("dialog", (dialog) => dialog.accept());
  const status = async () => (await page.locator("#status").textContent()) || "";
  await openLab(page, liveSite, liveSite.data.lab.defaultSketch);
  const code = page.locator("#code");
  await runLabCode(page, `${await code.inputValue()}\nfunction draw() { background(0); }`);
  if (!(await status()).includes("Your sketch is running")) throw new Error("Lab did not report the edited sketch as running");

  // An error inside draw() happens on p5's own animation frame. The Lab must
  // report it there, or the canvas freezes while the status says "running".
  await code.fill(`${await code.inputValue()}\nfunction draw() { throw new Error("Smoke test draw error"); }`);
  await page.locator("#run-button").click();
  for (const wait of [500, 800]) {
    await page.waitForTimeout(wait);
    const text = await status();
    if (!text.includes("Smoke test draw error") || text.includes("Your sketch is running")) {
      throw new Error(`Lab did not keep reporting a runtime error thrown inside draw(): "${text}"`);
    }
  }
  await page.locator("#reset-button").click();
  await page.waitForTimeout(300);
  if (!(await status()).includes("Your sketch is running")) throw new Error("Lab did not recover after Reset");
  await page.close();
}

async function checkLabSketches(browser) {
  const page = await browser.newPage();
  await checkAllLabSketchesLoad(page, liveSite);
  await page.close();
}

const { chromium } = await loadPlaywright();
const browser = await chromium.launch();

try {
  const page = await browser.newPage();
  await checkAddresses(page);
  await page.close();
  await checkHome(browser);
  await checkPreviews(browser);

  // These use separate browser contexts, so they can run side by side.
  await Promise.all([checkEveryPage(browser), checkLabSketches(browser), checkLabErrors(browser)]);
  await checkLab(browser, liveSite);
  await Promise.all([
    checkMouseShapesReassignmentRegression(browser),
    checkBouncingBallStateRegression(browser),
    checkRecursiveTreeSafetyNet(browser),
    checkParticlesFollowSafetyNet(browser),
  ]);

  console.log("Browser smoke test passed.");
} finally {
  await browser.close();
  if (server) await server.close();
}
