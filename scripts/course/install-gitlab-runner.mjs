import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { requireCourseRoot, run } from "./common.mjs";
await requireCourseRoot();
assert.equal(process.platform, "win32");
const input = (await readFile("scripts/course/setup-gitlab-runner.sh", "utf8")).replaceAll("\r\n", "\n");
console.log(run("wsl", ["-d", "itmo-build-deploy-ci", "-u", "root", "--exec", "sh", "-s"], {
  input,
  timeout: 360000,
}).stdout);
