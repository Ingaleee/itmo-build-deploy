import { test } from "node:test";
import assert from "node:assert/strict";
import { selectCourseRun, nextCourseJob } from "./ci-host-policy.mjs";

const revision = "a".repeat(40);
const courseRun = {
  id: 12,
  head_sha: revision,
  head_branch: "main",
  event: "push",
  path: ".github/workflows/course.yml",
};

test("the local host accepts only the exact course push revision", () => {
  assert.equal(selectCourseRun([courseRun], revision), courseRun);

  for (const change of [
    { head_sha: "b".repeat(40) },
    { head_branch: "develop" },
    { event: "pull_request" },
    { path: ".github/workflows/release.yml" },
  ]) {
    assert.equal(selectCourseRun([{ ...courseRun, ...change }], revision), undefined);
  }
});

test("the host serializes Linux jobs and refuses an early or failed deployment", () => {
  const gates = ["lint", "backend", "ansible", "images"].map((name) => ({
    name,
    status: "completed",
    conclusion: "success",
    labels: ["self-hosted", "linux", "itmo-build-deploy"],
  }));
  const deploy = {
    name: "kubernetes",
    status: "queued",
    labels: ["self-hosted", "Windows", "itmo-build-deploy-deploy"],
  };

  assert.equal(nextCourseJob([...gates, deploy]), "deploy");
  assert.throws(() => nextCourseJob([deploy]), /requires all build/);
  assert.throws(
    () => nextCourseJob([{ ...gates[0], conclusion: "failure" }, deploy]),
    /did not succeed/,
  );
  assert.throws(() => nextCourseJob([...gates, { ...deploy, labels: ["linux"] }]));
  assert.equal(
    nextCourseJob([
      { ...gates[0], status: "in_progress" },
      { ...gates[1], status: "queued" },
    ]),
    null,
  );
  assert.equal(nextCourseJob([{ ...gates[1], status: "queued" }]), "build");
});
