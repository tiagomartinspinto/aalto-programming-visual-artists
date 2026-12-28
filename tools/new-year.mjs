import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { livePath, liveYear, root } from "./live-site.mjs";

// Creates years/YYYY-YYYY/ with everything a year needs except its sessions
// and sketches. Nothing on the public site changes until the new year is
// named in tools/live-site.mjs.
const year = process.argv[2];
if (!/^\d{4}-\d{4}$/.test(year || "")) {
  console.error("Usage: npm run new:year -- YYYY-YYYY");
  process.exit(1);
}

const target = path.join(root, "years", year);
if (existsSync(target)) {
  console.error(`years/${year} already exists.`);
  process.exit(1);
}

for (const directory of ["sessions", "source", "web", "projects", "assets/teaching"]) {
  mkdirSync(path.join(target, directory), { recursive: true });
}

// The Lab and p5.js are the same every year. The project briefs are a draft to edit.
copyFileSync(path.join(livePath, "web", "lab.html"), path.join(target, "web", "lab.html"));
cpSync(path.join(livePath, "web", "vendor"), path.join(target, "web", "vendor"), { recursive: true });
const projects = readFileSync(path.join(livePath, "projects", "index.html"), "utf8");
writeFileSync(path.join(target, "projects", "index.html"), projects.replaceAll(liveYear, year));

writeFileSync(path.join(target, "README.md"), `# ${year}

Programming for Visual Artists course material for ${year}.

See "Starting a New Academic Year" in [MAINTAINING.md](../../MAINTAINING.md).
`);

writeFileSync(path.join(target, "course-data.js"), `// Source of truth for the ${year} sessions and sketches.
// tools/build-pages.mjs writes the session pages, the sketch pages and the
// session list on the home page from this file, and the Lab reads it in the
// browser. After a change, run npm run build and npm run check.
// Copy the shape of a session and a sketch from the previous year.
window.COURSE_DATA = {
  year: "${year}",
  lab: {
    defaultSketch: "",
  },
  sessions: [],
  sketches: [],
};
`);

console.log(`Created years/${year}. ${liveYear} is still the public year. Next: add sessions and sketches to years/${year}/course-data.js, review its projects page, then follow "Starting a New Academic Year" in MAINTAINING.md.`);
