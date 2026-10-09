import test from "node:test";
import assert from "node:assert/strict";
import { expectedCiProject, validateCiProject } from "./cleanup-ci.mjs";
test("CI cleanup accepts the current GitHub run only", () => {
  const env = { GITHUB_ACTIONS: "true", GITHUB_RUN_ID: "1234" };
  assert.equal(expectedCiProject(env), "itmo-build-deploy-ci-1234");
  assert.doesNotThrow(() => validateCiProject("itmo-build-deploy-ci-1234", env));
  assert.throws(() => validateCiProject("itmo-build-deploy-ci-1233", env));
});
test("CI cleanup accepts an isolated GitLab pipeline", () => {
  assert.equal(expectedCiProject({ GITLAB_CI: "true", CI_PIPELINE_ID: "5678" }), "itmo-build-deploy-ci-5678");
});
test("CI cleanup rejects local coursework and original application data", () => {
  const env = { GITHUB_ACTIONS: "true", GITHUB_RUN_ID: "1234" };
  for (const project of ["itmo-build-deploy-course", "mesh-showcase", "another-project"])
    assert.throws(() => validateCiProject(project, env));
});
test("CI cleanup requires real CI context and a numeric identifier", () => {
  for (const env of [{}, { GITHUB_RUN_ID: "1234" }, { GITHUB_ACTIONS: "true", GITHUB_RUN_ID: "../course" }])
    assert.throws(() => expectedCiProject(env));
});
