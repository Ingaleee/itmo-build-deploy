// Run only after the coursework Docker environment is available.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { requireCourseRoot, run, composeArgs, services, parseEnv, evidence } from "./common.mjs";

await requireCourseRoot();
const env = parseEnv(await readFile(".env.course", "utf8"));
const secrets = Object.entries(env)
  .filter(([key]) => /PASSWORD|TOKEN|SECRET/.test(key))
  .map(([, value]) => value);
const course = (args) => run("docker", [...composeArgs, ...args], { secrets });
const config = JSON.parse(course(["config", "--format", "json"]).stdout);
assert.match(config.name, /^itmo-build-deploy-(?:course|ci-\d+)$/);
for (const [component, service] of [
  ["api", "api"],
  ["web", "web"],
  ["postgres", "db"],
]) {
  assert.ok(
    config.services[service].image.includes("itmo-build-deploy-" + component),
    "Unexpected course image",
  );
}
if (process.argv.includes("--start")) {
  course(["up", "-d", "--wait", "db"]);
  course(["run", "--rm", "storage-init"]);
  course(["run", "--rm", "api", "bundle", "exec", "rails", "db:prepare", "db:seed"]);
  course(["up", "-d", "--wait", ...services.filter((s) => s !== "db")]);
}
run(process.execPath, ["scripts/course/check.mjs"], { secrets });
const expected = randomBytes(16).toString("hex");
const table = "itmo_build_deploy_volume_probe";
const psql = (sql) =>
  course([
    "exec",
    "-T",
    "db",
    "psql",
    "-U",
    "mesh",
    "-d",
    "mesh_development",
    "-v",
    "ON_ERROR_STOP=1",
    "-Atc",
    sql,
  ]).stdout.trim();
const before = course(["ps", "-q", "db"]).stdout.trim();
assert.ok(before, "Course DB container is missing");
let probeCreated = false;
try {
  course(["stop", ...services.filter((s) => s !== "db")]);
  psql(
    `CREATE TABLE IF NOT EXISTS ${table} (value text PRIMARY KEY); INSERT INTO ${table} VALUES ('${expected}');`,
  );
  probeCreated = true;
  course(["up", "-d", "--force-recreate", "--wait", "db"]);
  const after = course(["ps", "-q", "db"]).stdout.trim();
  assert.ok(after && before !== after, "DB container was not recreated");
  assert.equal(
    psql(`SELECT value FROM ${table} WHERE value='${expected}';`),
    expected,
    "Data lost after DB recreation",
  );
  const images = [];
  for (const service of ["api", "web", "db"]) {
    const image = JSON.parse(
      run("docker", ["image", "inspect", config.services[service].image], { secrets }).stdout,
    )[0];
    images.push({
      service,
      reference: config.services[service].image,
      id: image.Id,
      size_bytes: image.Size,
      repo_digests: image.RepoDigests,
    });
  }
  await evidence("compose-volume", {
    environment: "Isolated coursework Docker Compose",
    project: config.name,
    db_container_before: before,
    db_container_after: after,
    data_preserved: true,
    images,
    scope:
      "A unique SQL probe survived actual DB container recreation with the named volume retained.",
  });
} finally {
  try {
    if (probeCreated) psql(`DELETE FROM ${table} WHERE value='${expected}';`);
  } finally {
    course(["up", "-d", "--wait", ...services.filter((s) => s !== "db")]);
  }
}
run(process.execPath, ["scripts/course/check.mjs"], { secrets });
console.log("Course Compose HTTP, image metadata and volume persistence passed.");
