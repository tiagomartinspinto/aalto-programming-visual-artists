import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadCourseData } from "./course-data-loader.mjs";
import { livePath, liveYear, relative, root } from "./live-site.mjs";

// Writes the repeated pages from years/<live year>/course-data.js:
// every session, sketch and worksheet page, the year redirect and the session
// list on the home page. With --check it only reports pages that are out of date.

const checkOnly = process.argv.includes("--check");
const { classTime, sessions, sketches } = loadCourseData(path.join(livePath, "course-data.js"));
const stale = [];

const html = (text) => String(text)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
// Text from the course data and worksheets marks code words with `backticks`.
const rich = (text) => html(text).replace(/`([^`]+)`/g, "<code>$1</code>");
const plain = (text) => String(text).replaceAll("`", "");
// "2027-03-02" becomes "Tue 2 March", with the year if asked. A session without
// a date shows none.
function classDate(session, withYear = false) {
  if (!session.date) return "";
  const day = new Date(`${session.date}T00:00:00Z`);
  const part = (options) => day.toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
  const words = [part({ weekday: "short" }), part({ day: "numeric" }), part({ month: "long" })];
  if (withYear) words.push(part({ year: "numeric" }));
  return `<time datetime="${session.date}">${words.join(" ")}</time>`;
}
// The third line of the plan: a taught class, or timed steps for self-study.
function duringPlan(session) {
  if (!session.selfStudy) return `<h2>During class</h2>
            <p>${rich(session.during)}</p>`;
  return `<h2>Self-study plan</h2>
            <ol class="study-steps">
${session.selfStudy.map((step) => `              <li><strong>${rich(step.title)}</strong>, ${step.minutes} min. ${rich(step.text)}</li>`).join("\n")}
            </ol>`;
}
const number = (session) => Number(session.id.replace("session-", ""));
const sketchesIn = (session) => sketches.filter((sketch) => sketch.session === session.id);

function write(filePath, content) {
  if (existsSync(filePath) && readFileSync(filePath, "utf8") === content) return;
  stale.push(relative(filePath));
  if (checkOnly) return;
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
}

function canvasRatio(sketch) {
  const source = readFileSync(path.join(livePath, "web", sketch.id, "sketch.js"), "utf8");
  const size = source.match(/createCanvas\(\s*(\d+)\s*,\s*(\d+)/);
  return size ? Number((size[1] / size[2]).toFixed(4)) : 1;
}

function preview(sketch, base) {
  const demo = sketch.demo ? `?demo=${sketch.demo}` : "";
  return `<iframe class="sketch-frame" src="${base}${sketch.page}${demo}" title="${html(sketch.title)}, running" sandbox="allow-scripts" loading="lazy" scrolling="no" tabindex="-1"></iframe>`;
}

function head({ title, description, up, scripts = "" }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none';">
    <link rel="icon" href="${up}favicon.svg" type="image/svg+xml">
    <title>${html(plain(title))} - Programming for Visual Artists</title>
    <meta name="description" content="${html(plain(description))}">
    <meta name="theme-color" content="#ffffff">
    <link rel="stylesheet" href="${up}assets/site.css">${scripts}
  </head>`;
}

function header(up, year, labSketch) {
  return `<header class="site-header">
      <a class="site-name" href="${up}">Programming for Visual Artists</a>
      <nav aria-label="Course">
        <a href="${up}#sessions">Sessions</a>
        <a href="${year}projects/">Projects</a>
        <a href="${year}web/lab.html${labSketch ? `?sketch=${labSketch.id}` : ""}">Lab</a>
      </nav>
    </header>`;
}

const footer = `<footer class="site-footer">
      <p>Taught by <a href="https://tiagomartinspinto.com">Tiago Martins Pinto</a>, <a href="mailto:tiago.martinspinto@aalto.fi">tiago.martinspinto@aalto.fi</a></p>
      <p class="quiet">Authored and maintained by Tiago Martins Pinto. Used in teaching at Aalto University; not an official Aalto University publication.</p>
    </footer>`;

function homeSession(session) {
  const base = `years/${liveYear}/`;
  return `        <article class="session-row split" id="${session.id}">
          <div class="session-text">
            <span class="session-number" aria-hidden="true">${number(session)}</span>
            <h3><a href="${base}sessions/${session.id}/"><span class="visually-hidden">Session ${number(session)}: </span>${rich(session.title)}</a></h3>
            <p>${rich(session.description)}</p>${session.date ? `
            <p class="class-date">${classDate(session)}${session.selfStudy ? ", self-study" : ""}</p>` : ""}
          </div>
          <ul class="sketch-wall">
${sketchesIn(session).map((sketch) => `            <li style="--ratio: ${canvasRatio(sketch)}">
              ${preview(sketch, base)}
              <a href="${base}web/lab.html?sketch=${sketch.id}">${html(sketch.title)}</a>
            </li>`).join("\n")}
          </ul>
        </article>`;
}

function sessionPage(session, index) {
  const up = "../../../../";
  const year = "../../";
  const own = sketchesIn(session);
  const next = sessions[index + 1];
  return `${head({ title: `Session ${number(session)}: ${session.title}`, description: session.description, up })}
  <body>
    <a class="skip-link" href="#session-content">Skip to the session</a>
    ${header(up, year, own[0])}
    <nav class="session-strip" aria-label="Sessions">
      <span>Session</span>
      <ol>
${sessions.map((item) => `        <li><a href="../${item.id}/"${item === session ? ' aria-current="page"' : ""} title="${html(item.title)}">${number(item)}</a></li>`).join("\n")}
      </ol>
    </nav>

    <main id="session-content">
      <div class="page-head wide">
        <h1>${html(session.title)}</h1>${session.date ? `
        <p class="class-date">${classDate(session, true)}${session.selfStudy ? ", self-study" : classTime ? `, ${html(classTime)}` : ""}</p>` : ""}
        <p class="lede">${rich(session.intro)}</p>${session.slides ? `
        <p><a href="${year}${session.slides}">Slides (PDF)</a></p>` : ""}
      </div>

      <div class="section split">
        <section class="plan" aria-label="Class plan">
          <div>
            <h2>${session.selfStudy ? "Before you start" : "Before class"}</h2>
            <p>${rich(session.before)}</p>
          </div>
          <div>
            ${duringPlan(session)}
          </div>
          <div>
            <h2>${session.selfStudy ? "Bring to the next class" : "After class"}</h2>
            <p>${rich(session.after)}</p>
          </div>
          <button class="text-button" id="pause-sketches" type="button" hidden>Pause sketches</button>
        </section>
        <div class="stack">${session.sketchNote ? `
          <p class="sketch-note">${rich(session.sketchNote)}</p>` : ""}
          <ul class="sketch-list">
${own.map((sketch) => `            <li class="sketch-item" style="--ratio: ${canvasRatio(sketch)}">
              ${preview(sketch, year)}
              <h2>${html(sketch.title)}</h2>
              <p>${rich(sketch.description)} You can ${rich(sketch.try)}</p>
              <p class="actions">
                <a class="button" href="${year}web/lab.html?sketch=${sketch.id}">Edit in the Lab</a>
                <a href="${year}${sketch.page}worksheet.html">Worksheet</a>
                <a href="${year}${sketch.page}">View alone</a>
                <a href="${year}${sketch.source}">Processing code</a>
              </p>
            </li>`).join("\n")}
          </ul>
        </div>
      </div>
${(session.ideas || []).length ? `
      <div class="section">
${session.ideas.map((idea) => `        <section class="idea">
          <div>
            <h2>${rich(idea.title)}</h2>
            <p>${rich(idea.text)}</p>
          </div>
          <img src="${year}${idea.image}" alt="${html(idea.alt)}">
        </section>`).join("\n")}
      </div>
` : ""}
      <p class="next-session">Next: ${next
    ? `<a href="../${next.id}/">Session ${number(next)}, ${html(next.title)}</a>`
    : `<a href="${year}projects/">Projects</a>`}</p>
    </main>
    ${footer}
    <script src="${up}assets/previews.js"></script>
  </body>
</html>
`;
}

function sketchPage(sketch) {
  const up = "../../../../";
  const year = "../../";
  const session = sessions.find((item) => item.id === sketch.session);
  return `${head({
    title: sketch.title,
    description: sketch.description,
    up,
    // In the head, so a preview frame never shows the words around the canvas.
    scripts: `\n    <script src="${up}assets/sketch-page.js"></script>`,
  })}
  <body class="sketch-page">
    <a class="skip-link" href="#sketch">Skip to the sketch</a>
    ${header(up, year, sketch)}
    <main>
      <div class="split">
        <div class="sketch-words stack">
          <p><a href="${year}sessions/${session.id}/">Session ${number(session)}</a></p>
          <h1>${html(sketch.title)}</h1>
          <p class="lede">${rich(sketch.description)}</p>
          <p class="actions">
            <a class="button" href="${year}web/lab.html?sketch=${sketch.id}">Edit in the Lab</a>
            <a href="worksheet.html">Worksheet</a>
            <a href="${year}${sketch.source}">Processing code</a>
          </p>
        </div>
        <div id="sketch"></div>
      </div>
    </main>
    <script src="../vendor/p5.min.js"></script>
    <script src="sketch.js"></script>
  </body>
</html>
`;
}

// A worksheet is a plain text file: a title, an introduction, then sections
// between "---" lines. A section may start with a heading such as
// "STEP 1 - Run It". Indented lines are code, a numbered list or questions.
function worksheetBlocks(text) {
  const blocks = [];
  for (const part of text.split(/\n\s*\n/)) {
    const lines = part.split("\n").filter((line) => line.trim());
    if (!lines.length) continue;
    const isIndented = lines.every((line) => line.startsWith("  "));
    const joined = lines.map((line) => line.trim()).join(" ");
    const last = blocks.at(-1);
    if (!isIndented) blocks.push({ type: "text", text: joined });
    else if (/^\d+\. /.test(joined)) blocks.push({ type: "steps", items: joined.split(/\s*\b\d+\. (?=[A-Z])/).filter(Boolean) });
    else if (joined.endsWith("?")) blocks.push({ type: "questions", items: joined.split(/(?<=\?)\s+/) });
    else {
      const code = lines.map((line) => line.slice(2)).join("\n");
      // A blank line inside a code example does not end it.
      if (last?.type === "code") last.text += `\n\n${code}`;
      else blocks.push({ type: "code", text: code });
    }
  }
  return blocks.map((block) => {
    const items = () => block.items.map((item) => `<li>${rich(item)}</li>`).join("");
    if (block.type === "code") return `<pre>${html(block.text)}</pre>`;
    if (block.type === "steps") return `<ol>${items()}</ol>`;
    if (block.type === "questions") return `<ul>${items()}</ul>`;
    return `<p${block.text.startsWith("In Processing,") ? ' class="quiet"' : ""}>${rich(block.text)}</p>`;
  }).join("\n            ");
}

function worksheetSection(text) {
  const [firstLine] = text.split("\n");
  const heading = firstLine.match(/^(?:STEP (\d+) - (.+)|(DEBUGGING MOMENT|OPTIONAL STRETCH)(?: - (.+))?)$/);
  if (!heading) return `        <section class="worksheet-step"><div>
            ${worksheetBlocks(text)}
        </div></section>`;
  const [, step, stepTitle, kind, kindTitle] = heading;
  const label = kind === "OPTIONAL STRETCH" ? "Optional stretch" : "Debugging moment";
  const title = step ? stepTitle : [label, kindTitle].filter(Boolean).join(": ");
  return `        <section class="worksheet-step"${step ? ` id="step-${step}"` : ""}>
          ${step ? `<span class="step-number" aria-hidden="true">${step}</span>\n          ` : ""}<div>
            <h2>${step ? `<span class="visually-hidden">Step ${step}: </span>` : ""}${rich(title)}</h2>
            ${worksheetBlocks(text.slice(firstLine.length))}
          </div>
        </section>`;
}

function worksheetPage(sketch) {
  const up = "../../../../";
  const year = "../../";
  const session = sessions.find((item) => item.id === sketch.session);
  const source = readFileSync(path.join(livePath, sketch.worksheet), "utf8").replaceAll("\r\n", "\n");
  // The first two lines name the course and the sketch; the page has its own title.
  const [intro, ...sections] = source.split("\n").slice(2).join("\n").split(/^---$/m).map((part) => part.trim()).filter(Boolean);
  const own = sketchesIn(session);
  const next = own[own.indexOf(sketch) + 1];
  return `${head({ title: `${sketch.title} worksheet`, description: `Step by step: ${sketch.description}`, up })}
  <body>
    <a class="skip-link" href="#worksheet">Skip to the worksheet</a>
    ${header(up, year, sketch)}
    <main>
      <div class="page-head wide">
        <p><a href="${year}sessions/${session.id}/">Session ${number(session)}</a></p>
        <h1>${html(sketch.title)} worksheet</h1>
      </div>
      <div class="section split worksheet">
        <div id="worksheet">
          <div class="stack">
            ${worksheetBlocks(intro)}
          </div>
${sections.map(worksheetSection).join("\n")}
        </div>
        <aside class="stack worksheet-sketch" aria-label="The sketch" style="--ratio: ${canvasRatio(sketch)}">
          ${preview(sketch, year)}
          <p class="actions">
            <a class="button" href="${year}web/lab.html?sketch=${sketch.id}">Edit in the Lab</a>
            <a href="./">View alone</a>
            <a href="${year}${sketch.source}">Processing code</a>
          </p>
          <button class="text-button" id="pause-sketches" type="button" hidden>Pause sketches</button>
        </aside>
      </div>
      <p class="next-session">${next
    ? `Next: <a href="../${next.id}/worksheet.html">${html(next.title)} worksheet</a>`
    : `Back to <a href="${year}sessions/${session.id}/">Session ${number(session)}, ${html(session.title)}</a>`}</p>
    </main>
    ${footer}
    <script src="${up}assets/previews.js"></script>
  </body>
</html>
`;
}

// Students may have saved the old year address, so it leads to the home page.
const yearRedirect = `${head({ title: liveYear, description: "The course page has moved to the home page.", up: "../../" })
  .replace("  </head>", '    <link rel="canonical" href="https://tiagomartinspinto.github.io/aalto-programming-visual-artists/">\n    <meta http-equiv="refresh" content="0; url=../../">\n  </head>')}
  <body>
    <main class="page-head">
      <h1>The course page has moved</h1>
      <p><a href="../../">Open the course page</a></p>
    </main>
  </body>
</html>
`;

sessions.forEach((session, index) => write(path.join(livePath, "sessions", session.id, "index.html"), sessionPage(session, index)));
sketches.forEach((sketch) => write(path.join(livePath, "web", sketch.id, "index.html"), sketchPage(sketch)));
sketches.forEach((sketch) => write(path.join(livePath, "web", sketch.id, "worksheet.html"), worksheetPage(sketch)));
write(path.join(livePath, "index.html"), yearRedirect);

// The home and 404 pages are edited by hand. Only the session list and the
// academic year in their text and links are filled in here.
const homePath = path.join(root, "index.html");
const home = readFileSync(homePath, "utf8");
const listPattern = /(<!-- sessions: written by tools\/build-pages\.mjs -->\n)[\s\S]*?( *<!-- \/sessions -->)/;
if (!listPattern.test(home)) throw new Error("index.html is missing the sessions markers");
write(homePath, home
  .replace(/\b20\d{2}-20\d{2}\b/g, liveYear)
  .replace(listPattern, (_, start, end) => `${start}${sessions.map(homeSession).join("\n")}\n${end}`));
const errorPath = path.join(root, "404.html");
write(errorPath, readFileSync(errorPath, "utf8").replace(/\b20\d{2}-20\d{2}\b/g, liveYear));

if (checkOnly && stale.length) {
  console.error(`Out of date, run npm run build:\n${stale.map((name) => `- ${name}`).join("\n")}`);
  process.exit(1);
}
console.log(checkOnly ? "Generated pages are up to date." : `Wrote ${stale.length} changed page(s).`);
