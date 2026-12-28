import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

// The one academic year on the public site. Earlier years live in archive/.
// To publish a new year, change this value and run npm run build.
export const liveYear = "2026-2027";

export const root = process.cwd();
export const livePath = path.join(root, "years", liveYear);

export function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if ([".git", "node_modules", "_site"].includes(entry.name)) return [];
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

export function relative(filePath) {
  return path.relative(root, filePath).replaceAll(path.sep, "/");
}

// Everything visitors can open. Docs, tools and archive/ stay in the
// repository but are not part of the public site.
export function publishedFiles() {
  return [".nojekyll", "index.html", "404.html", "favicon.svg", "social-preview.png", "assets", `years/${liveYear}`]
    .map((name) => path.join(root, name))
    .filter((target) => existsSync(target))
    .flatMap((target) => (path.extname(target) || target.endsWith(".nojekyll") ? [target] : walk(target)))
    .filter((filePath) => !/(^|[\\/])(README\.md|\.DS_Store)$/.test(filePath));
}
