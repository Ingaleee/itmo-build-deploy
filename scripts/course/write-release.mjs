import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const revision = process.env.BUILD_REVISION || "local";
assert.ok(revision === "local" || /^[a-f0-9]{40}$/.test(revision), "Use a full source commit SHA");
const version = JSON.parse(await readFile("package.json", "utf8")).version;
await writeFile(
  "apps/web/public/release.json",
  JSON.stringify({ application: "MESH", version, revision }) + "\n",
);
