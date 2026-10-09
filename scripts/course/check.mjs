import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { requireCourseRoot, waitFor, services } from "./common.mjs";

await requireCourseRoot();

const config = JSON.parse(
  execFileSync(
    "docker",
    [
      "compose",
      "--env-file",
      ".env.course",
      "-f",
      "infra/course/compose.yaml",
      "config",
      "--format",
      "json",
    ],
    { encoding: "utf8" },
  ),
);
assert.match(config.name, /^itmo-build-deploy-(?:course|ci-\d+)$/);
assert.ok(config.services.db.volumes.some((v) => v.type === "volume"));
assert.match(config.services.api.environment.DATABASE_URL, /@db:5432\//);
const checks = [];
for (const route of ["/", "/ready", "/api/v1/session"]) {
  const edgePort = config.services.edge.ports[0].published;
  const response = await waitFor(async () => {
    const result = await fetch(`http://127.0.0.1:${edgePort}${route}`, {
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(result.status, 200, route);
    await result.arrayBuffer();
    return result;
  }, route);
  checks.push({ route, status: response.status });
}
const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const rawContainers = execFileSync(
  "docker",
  [
    "compose",
    "--env-file",
    ".env.course",
    "-f",
    "infra/course/compose.yaml",
    "ps",
    "--format",
    "json",
  ],
  { encoding: "utf8" },
).trim();
const containers = rawContainers.startsWith("[")
  ? JSON.parse(rawContainers)
  : rawContainers
      .split("\n")
      .filter(Boolean)
      .map((row) => JSON.parse(row));
for (const service of services) {
  const container = containers.find((c) => c.Service === service);
  assert.ok(container, "Missing running service " + service);
  assert.equal(container.State, "running", service);
  if (["api", "web", "db"].includes(service)) assert.equal(container.Health, "healthy", service);
}
const evidence = {
  checked_at: new Date().toISOString(),
  revision,
  worktree_dirty: Boolean(
    execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim(),
  ),
  environment: `${process.platform}, isolated coursework Compose`,
  project: config.name,
  http_checks: checks,
  services: containers.map((c) => ({ service: c.Service, state: c.State, health: c.Health })),
  scope:
    "Application HTTP and service readiness; this does not establish a separate Ubuntu VM or remote deployment.",
};
await writeFile("docs/course/evidence/compose.json", JSON.stringify(evidence, null, 2) + "\n");
console.log("Course application, backend readiness and session API passed");
