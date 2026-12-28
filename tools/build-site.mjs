import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { publishedFiles, root } from "./live-site.mjs";

// Copies the public site, and nothing else, to _site/ for GitHub Pages.
const output = path.join(root, "_site");
rmSync(output, { recursive: true, force: true });
const files = publishedFiles();
for (const filePath of files) {
  const target = path.join(output, path.relative(root, filePath));
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(filePath, target);
}
console.log(`Copied ${files.length} files to _site/.`);
