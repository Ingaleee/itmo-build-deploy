import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { composeArgs, parseEnv, requireCourseRoot, run } from "./common.mjs";

export function expectedCiProject(env) {
  const id = env.GITHUB_ACTIONS === "true" ? env.GITHUB_RUN_ID
    : env.GITLAB_CI === "true" ? env.CI_PIPELINE_ID : undefined;
  assert.match(id || "", /^\d+$/, "Cleanup requires an actual CI run identifier");
  return `itmo-build-deploy-ci-${id}`;
}
export function validateCiProject(actual, env) {
  assert.equal(actual, expectedCiProject(env), "Refuse to delete local or unrelated Compose data");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await requireCourseRoot();
  let config;
  try { config = parseEnv(await readFile(".env.course", "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  if (config) {
    validateCiProject(config.COMPOSE_PROJECT_NAME, process.env);
    const actual = JSON.parse(run("docker", [...composeArgs, "config", "--format", "json"]).stdout);
    validateCiProject(actual.name, process.env);
    run("docker", [...composeArgs, "down", "--volumes"]);
    console.log("Removed only this ephemeral CI project's containers and volumes");
  }
}
