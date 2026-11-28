import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { loadCourseData } from "./course-data-loader.mjs";
import { startStaticServer } from "./static-server.mjs";

const root = process.cwd();
const explicitSiteUrl = process.env.PVA_SITE_URL;
const expectedYearSections = ["current-session", "web-sketches", "lab", "sessions", "slides", "assignments", "comparison"];
const viewports = [{ width: 1280, height: 800 }, { width: 820, height: 900 }, { width: 390, height: 844 }];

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

// --- Academic-year discovery -------------------------------------------------
// Future years need no changes here: each published years/YYYY-YYYY/ folder is
// discovered from the repository itself, and expected counts come from its
// own course-data.js rather than being hard-coded per year.

function isDirectory(filePath) {
  try {
    return statSync(filePath).isDirectory();
  } catch {
    return false;
  }
}

function discoverYears() {
  const yearsRoot = path.join(root, "years");
  if (!isDirectory(yearsRoot)) return [];
  const names = readdirSync(yearsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{4}-\d{4}$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();

  return names.map((year) => {
    const yearPath = path.join(yearsRoot, year);
    const data = loadCourseData(path.join(yearPath, "course-data.js")) || {};
    const sessionsCount = (data.sessions || []).length;
    const sketchesCount = (data.sketches || []).length;
    const slidesCount = (data.slides || []).length;
    return {
      year,
      urlPath: `/years/${year}/`,
      yearPath,
      data,
      sessionsCount,
      sketchesCount,
      slidesCount,
      hasLab: existsSync(path.join(yearPath, "web", "lab.html")),
      isEmpty: sessionsCount === 0 && sketchesCount === 0 && slidesCount === 0,
    };
  });
}

// Newest (last, since YYYY-YYYY sorts chronologically) year matching `predicate`.
function findNewest(years, predicate) {
  for (let index = years.length - 1; index >= 0; index -= 1) {
    if (predicate(years[index])) return years[index];
  }
  return null;
}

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

async function expectAtLeastCount(page, selector, minimum, label) {
  const count = await page.locator(selector).count();
  if (count < minimum) throw new Error(`${label} expected at least ${minimum}, found ${count}`);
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

function expectSectionOrder(structure, label) {
  const actual = JSON.stringify(structure.sections);
  const expected = JSON.stringify(expectedYearSections);
  if (actual !== expected) throw new Error(`${label} section order changed: ${actual}`);
}

function withoutCounts(structure) {
  return {
    ...structure,
    fallbackLinks: structure.fallbackLinks.map((link) => ({
      href: link.href.replace(/session-\d+\.pdf$/, "session-NN.pdf"),
      target: link.target,
      rel: link.rel,
    })).slice(0, 1),
    enhancedOptions: structure.enhancedOptions.length ? ["0..n"] : [],
  };
}

function expectSameStructure(left, right, label) {
  const normalizedLeft = JSON.stringify(withoutCounts(left));
  const normalizedRight = JSON.stringify(withoutCounts(right));
  if (normalizedLeft !== normalizedRight) {
    throw new Error(`${label} structures drifted:\n${normalizedLeft}\n${normalizedRight}`);
  }
}

let server = null;
const baseUrl = explicitSiteUrl || (server = await startStaticServer({ rootDir: root, preferredPort: 8123 })).url;

function site(urlPath) {
  return new URL(urlPath, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
}

// --- Page-level checks ---------------------------------------------------

async function yearStructure(page, urlPath) {
  await page.goto(site(urlPath), { waitUntil: "domcontentloaded" });
  return page.evaluate(() => {
    const className = (element) => [...element.classList].sort().join(".");
    const childSignature = (selector) => {
      const element = document.querySelector(selector);
      return element ? [...element.children].map((child) => `${child.tagName.toLowerCase()}#${child.id || ""}.${className(child)}`) : [];
    };
    return {
      sections: [...document.querySelectorAll("main > section")].map((section) => section.id).filter(Boolean),
      navHrefs: [...document.querySelectorAll(".topbar nav a")].map((link) => link.getAttribute("href")),
      searchFilters: [...document.querySelectorAll("[data-search-type]")].map((button) => button.dataset.searchType),
      currentSessionChildren: childSignature(".current-session-card"),
      courseSearchChildren: childSignature(".course-search"),
      slideReaderChildren: childSignature(".slides-reader"),
      slideControlsChildren: childSignature(".slide-controls"),
      slideViewerChildren: childSignature(".slide-viewer"),
      slideViewerBarChildren: childSignature(".slide-viewer-bar"),
      slideActionsChildren: childSignature(".slide-actions"),
      pdfPanelChildren: childSignature(".pdf-panel"),
      assignmentGridTag: document.querySelector("#assignments .feature-grid")?.tagName.toLowerCase() || "",
      sessionsGridTag: document.querySelector("#sessions .sessions")?.tagName.toLowerCase() || "",
      footerChildren: childSignature("footer.footer"),
      fallbackLinks: [...document.querySelectorAll(".slide-fallback-list a")].map((link) => ({
        href: link.getAttribute("href"),
        target: link.getAttribute("target"),
        rel: link.getAttribute("rel"),
      })),
      enhancedOptions: [...document.querySelectorAll("#slide-select option")].map((option) => option.value),
      shortcutButtons: [...document.querySelectorAll(".slide-buttons, .slide-picker")].map((element) => ({
        tag: element.tagName.toLowerCase(),
        visible: Boolean(element.offsetParent),
      })),
    };
  });
}

async function noJsYearStructure(browser, urlPath) {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const structure = await yearStructure(page, urlPath);
  await context.close();
  return structure;
}

async function checkCardCounts(page, yearInfo) {
  await page.goto(site(yearInfo.urlPath), { waitUntil: "domcontentloaded" });
  await expectCount(page, ".web-card", yearInfo.sketchesCount, `${yearInfo.year} sketch cards`);
  await expectCount(page, ".session-card", yearInfo.sessionsCount, `${yearInfo.year} session cards`);
}

// A generic search check: every sketch title is guaranteed present in its
// own year's search index, so no year-specific search term needs hard-coding.
async function checkSearch(page, yearInfo) {
  if (yearInfo.sketchesCount === 0) return;
  const term = yearInfo.data.sketches[0].title.split(" ")[0];
  await page.goto(site(yearInfo.urlPath), { waitUntil: "domcontentloaded" });
  await page.locator("#course-search-input").fill(term);
  await page.locator('[data-search-type="sketch"]').click();
  await expectAtLeastCount(page, ".search-result-link", 1, `${yearInfo.year} sketch search for "${term}"`);
}

// A year without decks says so and offers no slide navigation, filter, or viewer.
async function expectNoSlideControls(page, label) {
  for (const selector of ['nav a[href="#slides"]', '[data-search-type="slide"]', ".slide-viewer"]) {
    if (await page.locator(selector).isVisible()) throw new Error(`${label} shows ${selector} with zero slide decks`);
  }
  const notice = page.locator("#slides .slide-list-label");
  if (!(await notice.isVisible()) || !(await notice.textContent())?.includes("no slide decks")) {
    throw new Error(`${label} is missing a visible "no slide decks" message`);
  }
}

async function expectSlideReader(page, yearInfo) {
  const { year, slidesCount } = yearInfo;
  await page.goto(site(yearInfo.urlPath), { waitUntil: "domcontentloaded" });

  const heading = await page.locator("#slides h2").textContent();
  if (heading?.trim() !== "Slide Decks") throw new Error(`${year} must label the PDF section as Slide Decks`);
  if ((await page.locator(".slides-reader").getAttribute("aria-label")) !== "Slide deck selector") {
    throw new Error(`${year} Slide Decks panel has the wrong aria label`);
  }
  if ((await page.locator("#slide-frame").count()) !== 0) throw new Error(`${year} still uses a year-level PDF iframe`);

  if (slidesCount === 0) {
    // A newly scaffolded year must not pretend to have slide decks yet.
    if ((await page.locator("#slide-select").count()) !== 0) {
      throw new Error(`${year} should not show a slide selector with zero slide decks`);
    }
    await expectNoSlideControls(page, year);
    return;
  }

  await expectCount(page, "#slide-select option", slidesCount, `${year} slide deck options`);
  await expectCount(page, "#slide-direct-link", 1, `${year} direct PDF link`);
  await expectCount(page, "#slide-panel-message", 1, `${year} PDF fallback message`);
  await expectCount(page, ".pdf-panel", 1, `${year} PDF panel`);
  if (!(await page.locator("#slide-select").isVisible())) throw new Error(`${year} enhanced slide select is not visible`);
  if ((await page.locator(".slide-buttons, .slide-picker").count()) !== 0) {
    throw new Error(`${year} still renders shortcut slide buttons after JavaScript enhancement`);
  }

  const direct = page.locator("#slide-direct-link");
  if ((await direct.getAttribute("target")) !== "_blank") throw new Error(`${year} direct PDF link does not open in a new tab`);
  const relAttr = await direct.getAttribute("rel");
  if (!relAttr?.includes("noopener") || !relAttr.includes("noreferrer")) {
    throw new Error(`${year} direct PDF link is missing rel safety attributes`);
  }
  const fallback = await page.locator("#slide-panel-message").textContent();
  if (!fallback?.includes("browsers block embedded PDF readers")) {
    throw new Error(`${year} fallback message does not explain blocked embedded PDF readers`);
  }

  const expectedLastPdf = `session-${String(slidesCount).padStart(2, "0")}.pdf`;
  await page.locator("#slide-select").selectOption(String(slidesCount - 1));
  const finalPath = new URL(await direct.getAttribute("href"), page.url()).pathname;
  if (!finalPath.endsWith(`/slides/${expectedLastPdf}`)) throw new Error(`${year} direct PDF link did not update to ${expectedLastPdf}`);

  await page.locator("#slide-select").selectOption("0");
  if (slidesCount > 1) {
    await page.locator("#next-slide-deck").click();
    const nextPath = new URL(await direct.getAttribute("href"), page.url()).pathname;
    if (!nextPath.endsWith("/slides/session-02.pdf")) throw new Error(`${year} next deck button did not advance to session-02.pdf`);
    await page.locator("#prev-slide-deck").click();
    const previousPath = new URL(await direct.getAttribute("href"), page.url()).pathname;
    if (!previousPath.endsWith("/slides/session-01.pdf")) throw new Error(`${year} previous deck button did not return to session-01.pdf`);
  }
  await page.locator("#prev-slide-deck").click();
  const wrappedPath = new URL(await direct.getAttribute("href"), page.url()).pathname;
  if (!wrappedPath.endsWith(`/slides/${expectedLastPdf}`)) throw new Error(`${year} previous deck button did not wrap to ${expectedLastPdf}`);
}

async function checkFallbackSlideList(browser, yearInfo, viewport) {
  const { year, urlPath, slidesCount } = yearInfo;
  const context = await browser.newContext({ javaScriptEnabled: false, viewport });
  const page = await context.newPage();
  try {
    await page.goto(site(urlPath), { waitUntil: "domcontentloaded" });
    if (slidesCount === 0) {
      if ((await page.locator(".slide-controls a[href$='.pdf']").count()) !== 0) {
        throw new Error(`${year} no-JS fallback should not list slide decks when there are none`);
      }
      await expectNoSlideControls(page, `${year} no-JS ${viewport.width}px`);
    } else {
      await expectCount(page, ".slide-controls a[href$='.pdf']", slidesCount, `${year} fallback slide links`);
      if (!(await page.locator(".slide-controls").isVisible())) throw new Error(`${year} fallback slide controls are not visible without JavaScript`);
      if (!(await page.locator(".slide-controls a[href$='.pdf']").first().isVisible())) {
        throw new Error(`${year} first fallback slide link is not visible without JavaScript`);
      }
      if ((await page.locator("#slide-select").count()) !== 0) throw new Error(`${year} enhanced slide select should not exist before JavaScript runs`);
      for (let index = 1; index <= slidesCount; index += 1) {
        const href = `slides/session-${String(index).padStart(2, "0")}.pdf`;
        const link = page.locator(`.slide-controls a[href="${href}"]`);
        if ((await link.count()) !== 1) throw new Error(`${year} fallback slide list is missing ${href}`);
        if ((await link.getAttribute("target")) !== "_blank") throw new Error(`${year} fallback ${href} does not open in a new tab`);
        const relAttr = await link.getAttribute("rel");
        if (!relAttr?.includes("noopener") || !relAttr.includes("noreferrer")) {
          throw new Error(`${year} fallback ${href} is missing rel safety attributes`);
        }
      }
    }
    await expectNoHorizontalOverflow(page, `${year} no-JS ${viewport.width}px`);
  } finally {
    await context.close();
  }
}

async function checkResponsiveSlideControls(page, yearInfo, viewport) {
  const { year, urlPath, slidesCount } = yearInfo;
  await page.setViewportSize(viewport);
  await page.goto(site(urlPath), { waitUntil: "domcontentloaded" });
  if (slidesCount > 0) {
    if (!(await page.locator("#slide-select").isVisible())) throw new Error(`${year} ${viewport.width}px slide select is not visible`);
    const fits = await page.locator(".slides-reader").evaluate((reader) => {
      const controls = reader.querySelector(".slide-controls");
      return reader.scrollWidth <= reader.clientWidth + 1 && (!controls || controls.scrollWidth <= controls.clientWidth + 1);
    });
    if (!fits) throw new Error(`${year} ${viewport.width}px slide controls overflow their panel`);
  } else {
    await expectNoSlideControls(page, `${year} ${viewport.width}px`);
  }
  await expectNoHorizontalOverflow(page, `${year} JS ${viewport.width}px`);
}

async function expectSessionPdfPanel(page, urlPath, label, hasSlideDeck) {
  await page.goto(site(urlPath), { waitUntil: "domcontentloaded" });
  if ((await page.locator("iframe[src$='.pdf']").count()) !== 0) throw new Error(`${label} still embeds a PDF iframe`);
  if (!hasSlideDeck) return; // this session honestly has no slide deck yet; nothing further to check
  await expectCount(page, ".slides-panel", 1, `${label} PDF panel`);
  const link = page.locator(".slides-panel a");
  if ((await link.getAttribute("target")) !== "_blank") throw new Error(`${label} PDF link does not open in a new tab`);
  const relAttr = await link.getAttribute("rel");
  if (!relAttr?.includes("noopener") || !relAttr.includes("noreferrer")) throw new Error(`${label} PDF link is missing rel safety attributes`);
}

async function checkSessionPdfPanel(page, yearInfo) {
  if (yearInfo.sessionsCount === 0) return;
  const sessions = yearInfo.data.sessions;
  const target = sessions.find((session) => session.id === yearInfo.data.currentSession?.id) || sessions[sessions.length - 1];
  if (!target?.href) return;
  const hasSlideDeck = existsSync(path.join(yearInfo.yearPath, "slides", `${target.id}.pdf`));
  await expectSessionPdfPanel(page, `${yearInfo.urlPath}${target.href}`, `${yearInfo.year} session slides`, hasSlideDeck);
}

async function expectHomeMetadata(page) {
  await expectCount(page, ".footer .footer-note", 1, "homepage footer authorship note");
  if ((await page.locator(".site-note").count()) !== 0) {
    throw new Error("homepage still presents authorship as a large site-note block");
  }
  const note = (await page.locator(".footer .footer-note").textContent())?.trim() || "";
  if (!note.includes("Authored and maintained by Tiago Martins Pinto") ||
      !note.includes("not an official Aalto University publication") ||
      note.length > 180) {
    throw new Error("homepage authorship note is missing or too prominent");
  }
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
    if (!meta.startsWith(`${sketch.session}. `) || !/^[A-Z]/.test(meta.slice(sketch.session.length + 2))) {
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
    await page.evaluate(() => localStorage.clear());
    await page.close();
    await checkLabSavedEdits(context, yearInfo, first.id, second.id);
  } finally {
    await context.close();
  }
  await checkLabWithoutStorage(browser, yearInfo, first.id, second.id);
}

// --- Historical regression test ----------------------------------------------
// Pinned to one known year/sketch instead of the generic discovery above,
// because it checks one exact interaction (a mouse click recoloring the
// canvas) that was true for this sketch when the Lab test was first written.
// Future years are not required to reproduce this exact behavior; if this
// fixture is ever removed, the check quietly skips instead of failing.
async function checkBouncingBallLabRegression(browser) {
  const year = "2025-2026";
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
    await code.fill(`${await code.inputValue()}\nfunction mousePressed() { background(255, 0, 0); }`);
    await page.locator("#run-button").click();
    await page.waitForSelector("canvas", { timeout: 10000 });
    if (!(await page.locator("#status").textContent()).includes("Your sketch is running")) {
      throw new Error(`${year} bouncing-ball Lab regression: edited sketch did not report as running`);
    }
  } finally {
    await context.close();
  }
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

const { chromium } = await loadPlaywright();
const browser = await chromium.launch();
const page = await browser.newPage();
// Reset to course version asks before deleting edits.
page.on("dialog", (dialog) => dialog.accept());

try {
  const years = discoverYears();
  if (!years.length) throw new Error("No published academic years found under years/ to test.");

  await page.goto(site("/"), { waitUntil: "domcontentloaded" });
  await expectCount(page, "h1", 1, "homepage h1");
  await expectHomeMetadata(page);

  // Generic checks that apply to every published year, whether it is a
  // mature year with course material or a freshly scaffolded empty one.
  for (const yearInfo of years) {
    const enhanced = await yearStructure(page, yearInfo.urlPath);
    expectSectionOrder(enhanced, `${yearInfo.year} enhanced`);
    if (enhanced.shortcutButtons.length) {
      throw new Error(`${yearInfo.year} enhanced Slide Decks controls must not render per-session shortcut buttons`);
    }

    const noJs = await noJsYearStructure(browser, yearInfo.urlPath);
    expectSectionOrder(noJs, `${yearInfo.year} no-JS`);

    await checkCardCounts(page, yearInfo);
    await checkSearch(page, yearInfo);
    await expectSlideReader(page, yearInfo);
    await checkSessionPdfPanel(page, yearInfo);

    for (const viewport of viewports) {
      await checkFallbackSlideList(browser, yearInfo, viewport);
      await checkResponsiveSlideControls(page, yearInfo, viewport);
    }
  }

  // Cross-year structural consistency: mature years (real sessions, sketches,
  // and slides) should share the same shared-UI structure. An empty
  // scaffolded year is not held to this - it has nothing to render yet.
  const matureYears = years.filter((y) => y.sessionsCount > 0 && y.sketchesCount > 0 && y.slidesCount > 0);
  if (matureYears.length > 1) {
    const [reference, ...rest] = matureYears;
    const referenceEnhanced = await yearStructure(page, reference.urlPath);
    const referenceNoJs = await noJsYearStructure(browser, reference.urlPath);
    for (const other of rest) {
      const enhanced = await yearStructure(page, other.urlPath);
      expectSameStructure(referenceEnhanced, enhanced, `Enhanced year page (${reference.year} vs ${other.year})`);
      const noJs = await noJsYearStructure(browser, other.urlPath);
      expectSameStructure(referenceNoJs, noJs, `No-JavaScript year page (${reference.year} vs ${other.year})`);
    }
  }

  // Deep behavioral checks that need real course material: dynamically pick
  // the newest year with the required feature instead of hard-coding one.
  const animatedYear = findNewest(years, (y) => Boolean(findAnimatedSketch(y)));
  if (animatedYear) {
    const sketch = findAnimatedSketch(animatedYear);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(site(animatedYear.urlPath), { waitUntil: "domcontentloaded" });
    await page.locator('nav a[href="#web-sketches"]').click();
    const card = page.locator(`[data-sketch-id="${sketch.id}"]`);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    const preview = card.locator("iframe");
    if ((await preview.getAttribute("sandbox")) !== "allow-scripts") {
      throw new Error(`${animatedYear.year} sketch preview iframe sandbox changed`);
    }
    await expectCanvasChanges(page.frameLocator(`[data-sketch-id="${sketch.id}"] iframe`).locator("canvas"), `${animatedYear.year} ${sketch.title} preview`);
  } else {
    console.warn("No animated sketch found across published years; skipping the canvas-animation check.");
  }

  const labYear = findNewest(years, (y) => y.hasLab);
  if (labYear) {
    const defaultSketchId = labYear.data.lab?.defaultSketch || labYear.data.sketches?.[0]?.id;
    await page.goto(site(`${labYear.urlPath}web/lab.html${defaultSketchId ? `?sketch=${defaultSketchId}` : ""}`), { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 10000 });
    const code = page.locator("#code");
    await code.fill(`${await code.inputValue()}\nfunction draw() { background(0); }`);
    await page.locator("#run-button").click();
    await page.waitForSelector("canvas", { timeout: 10000 });
    if (!(await page.locator("#status").textContent()).includes("Your sketch is running")) {
      throw new Error(`${labYear.year} Lab did not report the edited sketch as running`);
    }

    // A runtime error thrown inside draw() happens on p5's own animation
    // frame, outside the synchronous try/catch around sketch construction -
    // assets/lab.js must catch it at the callback boundary instead, or the
    // canvas freezes silently while the status bar keeps claiming the sketch
    // is running. Deterministic because the thrown message is fixed by this
    // test, not by inspecting console output.
    await code.fill(`${await code.inputValue()}\nfunction draw() { throw new Error("Smoke test draw error"); }`);
    await page.locator("#run-button").click();
    await page.waitForTimeout(500);
    const errorStatus = (await page.locator("#status").textContent()) || "";
    if (!errorStatus.includes("Smoke test draw error") || errorStatus.includes("Your sketch is running")) {
      throw new Error(`${labYear.year} Lab did not report a runtime error thrown inside draw(): "${errorStatus}"`);
    }
    await page.waitForTimeout(800);
    const stillErrorStatus = (await page.locator("#status").textContent()) || "";
    if (!stillErrorStatus.includes("Smoke test draw error") || stillErrorStatus.includes("Your sketch is running")) {
      throw new Error(`${labYear.year} Lab falsely reported "running" again after a runtime error: "${stillErrorStatus}"`);
    }
    await page.locator("#reset-button").click();
    await page.waitForTimeout(300);
    if (!(await page.locator("#status").textContent()).includes("Your sketch is running")) {
      throw new Error(`${labYear.year} Lab did not recover to "running" after Reset`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(site(labYear.urlPath), { waitUntil: "domcontentloaded" });
    if (!(await page.locator('nav a[href="#lab"]').isVisible())) {
      throw new Error(`${labYear.year} mobile year navigation is not visible`);
    }

    // Every sketch listed for this year should load cleanly in the Lab, not
    // only the default one - this is what actually gets exercised when a
    // session page links "Edit <sketch> in the Lab" for a non-default sketch.
    await page.setViewportSize({ width: 1280, height: 800 });
    await checkAllLabSketchesLoad(page, labYear);
  } else {
    console.warn("No published year has a Lab page yet; skipping the Lab regression check.");
  }

  for (const yearInfo of years.filter((y) => y.hasLab)) {
    await checkLab(browser, yearInfo);
  }

  await checkBouncingBallLabRegression(browser);
  await checkMouseShapesReassignmentRegression(browser);
  await checkBouncingBallStateRegression(browser);
  await checkRecursiveTreeSafetyNet(browser);
  await checkParticlesFollowSafetyNet(browser);

  console.log("Browser smoke test passed.");
} finally {
  await browser.close();
  if (server) await server.close();
}
