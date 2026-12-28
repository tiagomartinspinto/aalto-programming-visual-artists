import { statSync } from "node:fs";
import path from "node:path";
import { relative, root, walk } from "./live-site.mjs";

const warnings = [];
const limits = new Map([
  [".pdf", 30 * 1024 * 1024],
  [".mp4", 20 * 1024 * 1024],
  [".jpg", 3 * 1024 * 1024],
  [".jpeg", 3 * 1024 * 1024],
  [".png", 3 * 1024 * 1024],
  [".gif", 5 * 1024 * 1024],
  [".svg", 300 * 1024],
  [".js", 1 * 1024 * 1024],
  [".css", 600 * 1024],
]);

for (const file of walk(root)) {
  const extension = path.extname(file).toLowerCase();
  const limit = limits.get(extension);
  if (!limit) continue;
  const size = statSync(file).size;
  if (size > limit) {
    warnings.push(`${relative(file)} is ${(size / 1024 / 1024).toFixed(1)} MB; consider compression or a smaller teaching asset.`);
  }
}

if (warnings.length) {
  console.warn(warnings.map((warning) => `- ${warning}`).join("\n"));
}

console.log("Asset size check completed.");
