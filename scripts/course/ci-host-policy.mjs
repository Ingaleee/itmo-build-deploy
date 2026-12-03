import assert from "node:assert/strict";

export function selectCourseRun(runs, revision) {
  assert.match(revision, /^[a-f0-9]{40}$/);

  const matches = runs.filter((run) => {
    return (
      run.head_sha === revision &&
      run.head_branch === "main" &&
      run.event === "push" &&
      run.path === ".github/workflows/course.yml"
    );
  });

  return matches.sort((left, right) => right.id - left.id)[0];
}

export function nextCourseJob(jobs) {
  const allowed = ["lint", "backend", "ansible", "images", "kubernetes"];

  for (const job of jobs) {
    assert.ok(allowed.includes(job.name), "Unknown job in the course workflow");

    if (job.status === "completed") {
      assert.equal(job.conclusion, "success", `Course job ${job.name} did not succeed`);
    }
  }

  if (jobs.some((job) => job.status === "in_progress")) {
    return null;
  }

  const queued = jobs.find((job) => job.status === "queued");
  if (!queued) {
    return null;
  }

  const labels = queued.labels.map((label) => label.toLowerCase());

  if (queued.name === "kubernetes") {
    for (const name of ["lint", "backend", "ansible", "images"]) {
      assert.ok(
        jobs.some((job) => job.name === name && job.conclusion === "success"),
        "Deployment requires all build and test gates",
      );
    }

    assert.ok(labels.includes("windows") && labels.includes("itmo-build-deploy-deploy"));
    return "deploy";
  }

  assert.ok(labels.includes("linux") && labels.includes("itmo-build-deploy"));
  return "build";
}
