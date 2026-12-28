import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { loadCourseData } from "./course-data-loader.mjs";
import { livePath, liveYear, publishedFiles, relative, root, walk } from "./live-site.mjs";
import { siteBasePath } from "./static-server.mjs";

const published = new Set(publishedFiles());
const errors = [];
const typoPattern = /isntru|animted|nexted|function_parame_ex|particlesperlinoise|seperate/i;
const privateFilePattern = /(^|\/)(\.env|\.env\..+|.*\.bak|.*\.backup|.*\.tmp|.*~|private-notes?|grades?|\.DS_Store)$/i;
const privateContentPattern = /(\b[A-Z0-9_]*(?:API_KEY|AUTH_TOKEN|ACCESS_TOKEN|SECRET)\b|ghp_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|\/Users\/ptiagomp\/Desktop|\/var\/folders\/)/;
// Legacy artifacts that should not return, scoped narrowly to exact
// filenames or external references rather than ordinary teaching vocabulary.
// Earlier versions of this check banned bare words like "student" or
// "gallery", which also rejects normal course prose - replaced with specific
// traces instead. Add new entries here only for concrete removed material
// (an exact filename, an exact removed external link), not general topics.
const removedLegacyFilename = /(^|\/)source\.txt$/i;
const removedExternalHostPattern = /openprocessing\.org/i;
const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const cspPattern = /<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/i;
const privacyNote = "Code edits run locally in your browser and are not uploaded.";
const publicRepoWarning = "This repository is public.";
const ownershipNotePattern = /authored and maintained by Tiago Martins Pinto/i;
function isDirectory(filePath) {
  try {
    return statSync(filePath).isDirectory();
  } catch {
    return false;
  }
}

function isExternal(value) {
  return /^(https?:|mailto:|tel:|data:|javascript:|about:|\/\/)/i.test(value);
}

function cleanLocalTarget(value) {
  return value.split("#")[0].split("?")[0];
}

function checkLocalTarget(sourceFile, value) {
  if (!value || value.startsWith("#") || isExternal(value) || value.includes("${") || value.includes("escapeHTML")) return;
  const cleanValue = cleanLocalTarget(value);
  if (!cleanValue) return;
  let target = path.resolve(path.dirname(sourceFile), cleanValue);
  if (isDirectory(target)) target = path.join(target, "index.html");
  if (!existsSync(target)) errors.push(`${relative(sourceFile)} references missing target: ${value}`);
  else if (published.has(sourceFile) && !published.has(target)) {
    errors.push(`${relative(sourceFile)} is public but links to a file that is not published: ${value}`);
  }
}

// 404.html is served at any missing URL depth, where a relative path would
// resolve under the missing path. Its local targets must use the project path.
function checkErrorPageTarget(sourceFile, value) {
  if (value.startsWith("#") || isExternal(value)) return;
  if (!value.startsWith(siteBasePath)) {
    errors.push(`404.html must start local paths with ${siteBasePath}: ${value}`);
    return;
  }
  checkLocalTarget(sourceFile, `./${value.slice(siteBasePath.length)}`);
}

function checkHtml(filePath) {
  const html = readFileSync(filePath, "utf8");
  const rel = relative(filePath);
  if (!cspPattern.test(html)) errors.push(`${rel} is missing a Content-Security-Policy meta tag`);

  for (const match of html.matchAll(/<(script|iframe)\b([^>]*)>/gi)) {
    const tag = match[1].toLowerCase();
    const src = match[2].match(/\bsrc=["']([^"']+)["']/i)?.[1];
    if (src && /^https?:\/\//i.test(src)) errors.push(`${rel} loads an external ${tag}: ${src}`);
  }

  for (const match of html.matchAll(/<link\b([^>]*)>/gi)) {
    const attributes = match[1];
    const href = attributes.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href && /^https?:\/\//i.test(href) && /\brel=["'][^"']*\bstylesheet\b/i.test(attributes)) {
      errors.push(`${rel} loads an external stylesheet: ${href}`);
    }
  }

  for (const match of html.matchAll(/\b(?:href|src|data-src|data-pdf)=["']([^"']+)["']/gi)) {
    if (rel === "404.html") checkErrorPageTarget(filePath, match[1]);
    else checkLocalTarget(filePath, match[1]);
  }

  const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/gi)].map((match) => match[1]));
  for (const match of html.matchAll(/\bhref=["']#([^"']+)["']/gi)) {
    if (match[1] && !ids.has(match[1])) errors.push(`${relative(filePath)} links to missing in-page section: #${match[1]}`);
  }

  const requiresSkipLink = rel === "index.html" ||
    rel === "404.html" ||
    /^years\/\d{4}-\d{4}\/(?:projects\/index\.html|web\/.+\.html|sessions\/session-\d+\/index\.html)$/.test(rel);
  if (requiresSkipLink) {
    const skipLink = [...html.matchAll(/<a\b([^>]*)>/gi)].find((match) => {
      const attributes = match[1];
      return /\bclass=["'][^"']*\bskip-link\b[^"']*["']/i.test(attributes) && /\bhref=["']#[^"']+["']/i.test(attributes);
    });
    if (!skipLink) {
      errors.push(`${rel} is missing a keyboard skip link`);
    } else {
      const target = skipLink[1].match(/\bhref=["']#([^"']+)["']/i)?.[1];
      if (target && !ids.has(target)) errors.push(`${rel} has a skip link to missing section: #${target}`);
    }
  }

  for (const match of html.matchAll(/\baria-controls=["']([^"']+)["']/gi)) {
    for (const target of match[1].split(/\s+/).filter(Boolean)) {
      if (!target.includes("${") && !ids.has(target)) errors.push(`${rel} has aria-controls pointing to missing id: ${target}`);
    }
  }

  for (const match of html.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)) {
    const attributes = match[2];
    const id = attributes.match(/\bid=["']([^"']+)["']/i)?.[1];
    const hasAccessibleName = /\baria-label=["'][^"']+["']/i.test(attributes) ||
      /\baria-labelledby=["'][^"']+["']/i.test(attributes) ||
      (id && new RegExp(`<label\\b[^>]*\\bfor=["']${id}["']`, "i").test(html));
    if (!hasAccessibleName) errors.push(`${rel} has a ${match[1]} control without an accessible name`);
  }

  for (const match of html.matchAll(/<iframe\b([^>]*)>/gi)) {
    const attributes = match[1];
    if (!/\btitle=["'][^"']+["']/i.test(attributes) && !attributes.includes("escapeHTML")) {
      errors.push(`${relative(filePath)} has an iframe without a title`);
    }
    if (!/\bloading=["']lazy["']/i.test(attributes) && !attributes.includes("escapeHTML")) {
      errors.push(`${relative(filePath)} has an iframe without loading="lazy"`);
    }
    if (!/\bsandbox=["'][^"']+["']/i.test(attributes) && !attributes.includes("escapeHTML")) {
      errors.push(`${relative(filePath)} has an iframe without a sandbox attribute`);
    }
    if ((/\bsrc=["'][^"']+\.pdf/i.test(attributes) || /\bclass=["'][^"']*\b(?:slides|pdf-frame)\b/i.test(attributes)) &&
      !/\bsandbox=["'][^"']*allow-same-origin[^"']*allow-downloads[^"']*["']/i.test(attributes)) {
      errors.push(`${relative(filePath)} has a PDF iframe without the expected PDF sandbox permissions`);
    }
  }

  for (const match of html.matchAll(/<a\b([^>]*)>/gi)) {
    const attributes = match[1];
    if (/\btarget=["']_blank["']/i.test(attributes) && !/\brel=["'][^"']*\bnoopener\b[^"']*\bnoreferrer\b[^"']*["']/i.test(attributes)) {
      errors.push(`${rel} opens a new tab without rel="noopener noreferrer"`);
    }
  }

  for (const match of html.matchAll(/<img\b([^>]*)>/gi)) {
    if (!/\balt=["'][^"']*["']/i.test(match[1])) errors.push(`${relative(filePath)} has an image without alt text`);
  }

  if (published.has(filePath) && /<iframe\b[^>]*\.pdf/i.test(html)) {
    errors.push(`${rel} embeds a PDF; link to it instead, because some browsers block embedded PDF readers`);
  }
}

// Every session and sketch needs the text and files that tools/build-pages.mjs
// and the Lab read. A new year with no sessions yet is valid.
function checkCourseData(filePath) {
  const data = loadCourseData(filePath);
  const rel = relative(filePath);
  if (!data) {
    errors.push(`${rel} does not define window.COURSE_DATA`);
    return;
  }
  const yearPath = path.dirname(filePath);
  if (data.year !== path.basename(yearPath)) errors.push(`${rel} has year "${data.year}", which does not match its folder`);

  const requireFields = (item, kind, fields) => {
    for (const field of fields) {
      if (!item[field]) errors.push(`${rel} ${kind} ${item.id || "(no id)"} is missing ${field}`);
    }
  };
  const collectIds = (items, kind) => {
    const ids = items.map((item) => item.id);
    ids.forEach((id, index) => {
      if (ids.indexOf(id) !== index) errors.push(`${rel} has a duplicate ${kind} id: ${id}`);
    });
    return new Set(ids);
  };

  const sessions = data.sessions || [];
  const sketches = data.sketches || [];
  const sessionIds = collectIds(sessions, "session");
  const sketchIds = collectIds(sketches, "sketch");

  for (const session of sessions) {
    requireFields(session, "session", ["id", "title", "description", "intro", "before", "during", "after"]);
    if (!/^session-\d{2}$/.test(session.id || "")) errors.push(`${rel} session id must look like session-01: ${session.id}`);
    if (session.date && (!/^\d{4}-\d{2}-\d{2}$/.test(session.date) || Number.isNaN(Date.parse(session.date)))) errors.push(`${rel} session date must look like 2027-03-02: ${session.date}`);
    for (const step of session.selfStudy || []) requireFields(step, `self-study step in ${session.id}`, ["title", "minutes", "text"]);
    if (session.slides) checkLocalTarget(filePath, session.slides);
    for (const idea of session.ideas || []) {
      requireFields(idea, `idea in ${session.id}`, ["title", "text", "image", "alt"]);
      checkLocalTarget(filePath, idea.image);
    }
  }
  for (const sketch of sketches) {
    requireFields(sketch, "sketch", ["id", "title", "session", "page", "source", "worksheet", "description", "try"]);
    if (!sessionIds.has(sketch.session)) errors.push(`${rel} sketch ${sketch.id} belongs to an unknown session: ${sketch.session}`);
    if (sketch.demo && !["move", "click"].includes(sketch.demo)) errors.push(`${rel} sketch ${sketch.id} has an unknown demo: ${sketch.demo}`);
    for (const target of [sketch.page, sketch.source, sketch.worksheet, `web/${sketch.id}/sketch.js`]) checkLocalTarget(filePath, target);
  }
  if (sketches.length && !sketchIds.has(data.lab?.defaultSketch)) {
    errors.push(`${rel} lab.defaultSketch does not name an existing sketch: ${data.lab?.defaultSketch}`);
  }

  // Every folder on disk should also be listed, or nobody can reach it.
  for (const [folder, ids] of [["sessions", sessionIds], ["web", sketchIds]]) {
    const directory = path.join(yearPath, folder);
    if (!existsSync(directory)) continue;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name !== "vendor" && !ids.has(entry.name)) {
        errors.push(`${relative(directory)}/${entry.name} is not listed in ${rel}`);
      }
    }
  }
}

function checkSiteWideRules() {
  if (!isDirectory(livePath)) errors.push(`years/${liveYear} does not exist, but tools/live-site.mjs publishes it`);
  const read = (name) => (existsSync(path.join(root, name)) ? readFileSync(path.join(root, name), "utf8") : "");
  const home = read("index.html");
  const readme = read("README.md");
  if (!ownershipNotePattern.test(home)) errors.push("index.html is missing the authorship note");
  if (!ownershipNotePattern.test(readme)) errors.push("README.md is missing the authorship and responsibility note");
  if (!readme.includes(publicRepoWarning)) errors.push("README.md is missing the public repository warning");
  if (!readme.includes(`years/${liveYear}/`)) errors.push(`README.md does not mention years/${liveYear}/`);
  if (!read("SECURITY.md")) errors.push("SECURITY.md is missing");

  const lab = read(`years/${liveYear}/web/lab.html`);
  if (!lab.includes(privacyNote)) errors.push("The Lab is missing its privacy note");
  const dataScript = lab.indexOf('src="../course-data.js"');
  const labScript = lab.indexOf('src="../../../assets/lab.js"');
  if (dataScript < 0 || labScript < dataScript) errors.push("The Lab must load course-data.js before assets/lab.js");

  // The Lab is the only page that may run code from text.
  for (const filePath of published) {
    if (!filePath.endsWith(".html") || filePath.endsWith(`web${path.sep}lab.html`)) continue;
    if (readFileSync(filePath, "utf8").includes("unsafe-eval")) errors.push(`${relative(filePath)} allows unsafe-eval`);
  }
  for (const filePath of published) {
    if (relative(filePath).startsWith("archive/")) errors.push(`${relative(filePath)} is archived but would be published`);
  }
}

for (const filePath of walk(root)) {
  const rel = relative(filePath);
  if (privateFilePattern.test(rel)) {
    errors.push(`${rel} looks like a private, temporary, or local-only file`);
  }
  if (typoPattern.test(rel) && rel !== "archive/2024-2026/years/2025-2026/FILENAME_NOTES.md") {
    errors.push(`${rel} still uses a typo-prone filename`);
  }
  if (/^years\/.+\/instructions_.+\.txt$/.test(rel) && (readFileSync(filePath, "utf8").split("`").length - 1) % 2) {
    errors.push(`${rel} has a backtick without a partner`);
  }
  if (removedLegacyFilename.test(rel)) {
    errors.push(`${rel} uses the removed legacy "source.txt" filename convention`);
  }
  if (/\.(?:html|js|css|md|txt|pde|rb|json|yml|yaml)$/i.test(filePath)) {
    const content = readFileSync(filePath, "utf8");
    if (privateContentPattern.test(content)) errors.push(`${rel} contains a private token pattern or local machine path`);
    const traceScanExempt = rel === "PROJECT_STATUS.md" || /(?:^|\/)vendor\/p5\.min\.js$/.test(rel);
    if (!traceScanExempt && removedExternalHostPattern.test(content)) {
      errors.push(`${rel} still references the removed OpenProcessing hosting link`);
    }
  }
  if (filePath.endsWith(".html")) checkHtml(filePath);
  if (/^years\/[^/]+\/course-data\.js$/.test(rel)) checkCourseData(filePath);
}
checkSiteWideRules();

if (errors.length) {
  console.error(errors.map((error) => `- ${error}`).join("\n"));
  process.exit(1);
}

console.log("Site checks passed.");
