const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const sourceDir = path.join(root, "src", "webview", "templates");
const targetDir = path.join(root, "out", "webview", "templates");

fs.mkdirSync(targetDir, { recursive: true });

for (const entry of fs.readdirSync(sourceDir)) {
  if (!entry.endsWith(".html")) continue;
  fs.copyFileSync(
    path.join(sourceDir, entry),
    path.join(targetDir, entry),
  );
}

console.log(`Copied webview templates to ${targetDir}`);
