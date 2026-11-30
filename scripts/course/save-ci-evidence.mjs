import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { requireCourseRoot, sourceInfo } from "./common.mjs";
await requireCourseRoot();
assert.ok(["linux", "win32"].includes(process.platform));
const github = process.env.GITHUB_ACTIONS === "true";
assert.ok(github || process.env.GITLAB_CI === "true", "Evidence export requires a CI job");
assert.equal(
  github ? process.env.GITHUB_REPOSITORY : process.env.CI_PROJECT_PATH,
  "Ingaleee/itmo-build-deploy",
);
const provider = github ? "github" : "gitlab";
const id = github ? process.env.GITHUB_RUN_ID : process.env.CI_PIPELINE_ID;
assert.match(id || "", /^\d+$/);
const job = process.argv[2];
assert.ok(["images", "ansible", "deploy"].includes(job));
const destination = path.join(os.homedir(), "itmo-build-deploy-ci-evidence", provider, id, job);
await mkdir(destination, { recursive: true, mode: 0o700 });
const names = (await readdir("docs/course/evidence")).filter((name) =>
  job === "images"
    ? ["compose.json", "compose-volume.json"].includes(name)
    : job === "ansible"
      ? ["ansible-local.json", "ansible-syntax.json"].includes(name)
      : /^kubernetes(?:-[a-z]+)*\.json$/.test(name),
);
assert.ok(names.length, "No verification evidence was produced");
const revision = sourceInfo().revision;
const saved = [];
for (const name of names) {
  const content = await readFile(path.join("docs/course/evidence", name), "utf8");
  const data = JSON.parse(content);
  // A failed run can leave inherited reports in the checkout; do not export them as current proof.
  if (data.revision !== revision) continue;
  assert.doesNotMatch(content, /(?:glpat-|glrt-|ghp_|github_pat_|BEGIN [A-Z ]*PRIVATE KEY)/);
  await writeFile(path.join(destination, name), content, { mode: 0o600 });
  saved.push(name);
}
assert.ok(saved.length, "No evidence belongs to the checked-out revision");
await writeFile(
  path.join(destination, "capture.json"),
  JSON.stringify(
    {
      captured_at: new Date().toISOString(),
      provider,
      run_id: id,
      job,
      revision,
      files: saved,
    },
    null,
    2,
  ) + "\n",
  { mode: 0o600 },
);
console.log(`Saved ${saved.length} current verification reports: ${destination}`);
