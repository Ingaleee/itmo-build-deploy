import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { run } from "./common.mjs";

export function validateCIEngine(info) {
  assert.equal(info.Name, "itmo-build-deploy-ci", "A workstation daemon cannot execute this CI");
  assert.ok(info.SecurityOptions.includes("name=rootless"), "Use the dedicated rootless daemon");
  assert.match(
    info.DockerRootDir,
    /^\/home\/student\//,
    "CI data must stay in the dedicated user's Linux filesystem",
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  validateCIEngine(
    JSON.parse(run("docker", ["info", "--format", "{{json .}}"], { timeout: 30000 }).stdout),
  );
  console.log("Dedicated rootless CI engine verified");
}
