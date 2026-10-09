import { readFile, mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { requireCourseRoot, run, composeArgs, parseEnv, evidence, redact } from "./common.mjs";
await requireCourseRoot();
const env = parseEnv(await readFile(".env.course", "utf8"));
const secrets = Object.entries(env)
  .filter(([key]) => /PASSWORD|SECRET|TOKEN/.test(key))
  .map(([, value]) => value);
const processEnv = { ...process.env, API_IMAGE: "itmo-build-deploy-api:tests" };
const course = (args, allowFailure = false) =>
  run("docker", [...composeArgs, ...args], {
    env: processEnv,
    secrets,
    timeout: 600000,
    allowFailure,
  });
await mkdir(".cache/course/backend", { recursive: true });
if (!process.argv.includes("--skip-build"))
  run(
    "docker",
    [
      "build",
      "--target",
      "verification",
      "-f",
      "infra/Dockerfile.api",
      "-t",
      "itmo-build-deploy-api:tests",
      ".",
    ],
    { secrets, timeout: 600000 },
  );
course(["up", "-d", "--wait", "db"]);
const results = [];
for (const [name, command] of [
  ["database", ["bundle", "exec", "rails", "db:prepare"]],
  ["rspec", ["bundle", "exec", "rspec", "--format", "progress"]],
  ["rubocop", ["bundle", "exec", "rubocop", "--no-parallel", "--format", "simple"]],
]) {
  const output = course(
    [
      "run",
      "--rm",
      "--no-deps",
      "-e",
      "RAILS_ENV=test",
      "-e",
      "MESH_INTERVIEW_DEMO=false",
      "-e",
      "BUNDLE_WITHOUT=",
      "api",
      ...command,
    ],
    true,
  );
  const sanitized = redact(output.stdout + "\n" + output.stderr, secrets);
  await writeFile(`.cache/course/backend/${name}.txt`, sanitized);
  assert.equal(
    output.status,
    0,
    name + " failed; see .cache/course/backend/" + name + ".txt\n" + sanitized.slice(-4500),
  );
  const summary =
    name === "rspec"
      ? sanitized.match(/\d+ examples?, \d+ failures?(?:, \d+ pending)?/)?.[0]
      : name === "rubocop"
        ? sanitized.match(/\d+ files? inspected[^\n]*/)?.[0]
        : "test databases prepared";
  assert.ok(summary, "No completed " + name + " summary");
  if (name === "rspec") assert.match(summary, /, 0 failures/);
  if (name === "rubocop") assert.match(summary, /no offenses detected/);
  results.push({ name, status: "passed", summary });
  console.log(name + ": " + summary);
}
await evidence("backend", {
  environment: "Dedicated coursework PostgreSQL test DBs and verification image",
  checks: results,
  scope:
    "RSpec and RuboCop executed inside a Linux verification container against only mesh_test and mesh_queue_test.",
});
