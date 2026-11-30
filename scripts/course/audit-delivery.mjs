import assert from "node:assert/strict";
import { evidence, requireCourseRoot, run } from "./common.mjs";
await requireCourseRoot();
const tested = "b4060f2c059f47894aeaf1c8abf659b51daac1ae";
const paths = [
  "apps",
  "contracts",
  "infra/helm",
  "infra/Dockerfile.api",
  "infra/Dockerfile.web",
  "infra/Dockerfile.postgres",
];
const matches =
  run("git", ["diff", "--quiet", tested, "--", ...paths], { allowFailure: true }).status === 0 &&
  run("git", ["ls-files", "--others", "--exclude-standard", "--", ...paths]).stdout.trim() === "";
await evidence("application-source-provenance", {
  tested_revision: tested,
  compared_paths: paths,
  working_source_matches_tested_revision: matches,
  status: matches ? "verified" : "changed",
  scope: matches
    ? "Application sources match the historical tested revision; this is not a new CI result."
    : "Application/Helm/build sources have changed since the historical successful CI. A new pipeline and application acceptance are required.",
});
if(process.argv.includes("--source-only")) process.exit(0);
assert.equal(
  process.platform,
  "win32",
  "The CI endpoint audit targets the Windows/WSL workstation",
);
const host = JSON.parse(
  run("docker", ["info", "--format", "{{json .}}"], { timeout: 30000 }).stdout,
);
const uid = run("wsl", [
  "-d",
  "itmo-build-deploy-ci",
  "-u",
  "student",
  "--exec",
  "id",
  "-u",
]).stdout.trim();
assert.match(uid, /^\d+$/);
const socket = `unix:///run/user/${uid}/docker.sock`;
const endpoint = JSON.parse(
  run(
    "wsl",
    [
      "-d",
      "itmo-build-deploy-ci",
      "-u",
      "student",
      "--exec",
      "docker",
      "-H",
      socket,
      "info",
      "--format",
      "{{json .}}",
    ],
    { timeout: 30000 },
  ).stdout,
);
const mountCheck = run(
  "wsl",
  ["-d", "itmo-build-deploy-ci", "--exec", "sh", "-c", "test ! -e /mnt/c"],
  { allowFailure: true },
);
const safe =
  endpoint.Name === "itmo-build-deploy-ci" &&
  endpoint.ID !== host.ID &&
  mountCheck.status === 0 &&
  endpoint.SecurityOptions.includes("name=rootless") &&
  endpoint.DockerRootDir.startsWith("/home/student/");
await evidence("ci-isolation", {
  status: safe ? "verified" : "blocked",
  dedicated_endpoint_verified: safe,
  host_engine: { name: host.Name, id: host.ID },
  runner_endpoint: {
    distro: "itmo-build-deploy-ci",
    socket: socket,
    name: endpoint.Name,
    id: endpoint.ID,
  },
  windows_drive_not_mounted: mountCheck.status === 0,
  scope: safe
    ? "The runner endpoint names a separate Docker engine and no automatic Windows mount exists. This is an environment check, not a pipeline result."
    : "The runner endpoint resolves to the workstation Docker engine. Starting a runner is blocked; no job is executed. Historical successful pipelines retain their original revisions. Docker Desktop and other projects were not restarted or reconfigured.",
});
console.log(
  safe
    ? "PASS: independent CI engine endpoint verified"
    : "BLOCKED: runner endpoint is shared with the workstation; runner was not started",
);
process.exitCode = safe ? 0 : 1;
