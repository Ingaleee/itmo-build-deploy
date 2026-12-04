import assert from "node:assert/strict";
import https from "node:https";
import { readFile, rename, writeFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import { evidence, requireCourseRoot, run, waitFor } from "./common.mjs";

import { clusterProfile, requireCluster, courseTool } from "./cluster-profile.mjs";

await requireCourseRoot();
const profile = clusterProfile();
await requireCluster(profile);
const ca = await readFile(profile.certificate);
const origin = profile.origin;
const continuityFile = path.join(profile.cache, "application-continuity.local.json");
const kubectl = courseTool("kubectl");
const kube = (args, options) => {
  return run(
    kubectl,
    [
      "--kubeconfig",
      profile.kubeconfig,
      "--context",
      profile.context,
      "-n",
      profile.namespace,
      ...args,
    ],
    options,
  ).stdout;
};

let previousContinuity;
try {
  const content = await readFile(continuityFile, "utf8");
  try {
    previousContinuity = JSON.parse(content);
  } catch {
    throw Error("The private application continuity file is not valid JSON");
  }
  assert.ok(
    previousContinuity?.schema_version === 1 &&
      previousContinuity.context === profile.context &&
      previousContinuity.origin === origin &&
      typeof previousContinuity.account_id === "string" &&
      typeof previousContinuity.project_id === "string" &&
      typeof previousContinuity.project_title === "string" &&
      typeof previousContinuity.release?.version === "string" &&
      /^[a-f0-9]{40}$/.test(previousContinuity.release?.revision || "") &&
      /^[a-f0-9-]{36}$/.test(previousContinuity.marker || "") &&
      previousContinuity.file_path ===
        `/app/storage/course-acceptance-${previousContinuity.marker}`,
    "The private continuity record does not match this course environment",
  );
  assert.ok(
    Array.isArray(previousContinuity.cookies) &&
      previousContinuity.cookies.length > 0 &&
      previousContinuity.cookies.every((entry) => {
        return (
          Array.isArray(entry) &&
          entry.length === 2 &&
          entry.every((value) => typeof value === "string" && value.length > 0) &&
          !/[\s=;]/.test(entry[0]) &&
          !/[\r\n;]/.test(entry[1])
        );
      }),
    "The private continuity cookies are invalid",
  );
  assert.equal(
    new Set(previousContinuity.cookies.map(([name]) => name)).size,
    previousContinuity.cookies.length,
    "The private continuity record repeats a cookie name",
  );
} catch (error) {
  if (error.code !== "ENOENT") {
    throw error;
  }
}

let cookies = new Map();
let csrf;
async function request(method, pathname, data, idempotencyKey) {
  const body = data ? JSON.stringify(data) : undefined;
  return new Promise((resolve, reject) => {
    const req = https.request(
      origin + pathname,
      {
        method,
        ca,
        lookup: (_hostname, options, callback) =>
          options.all
            ? callback(null, [{ address: profile.address, family: 4 }])
            : callback(null, profile.address, 4),
        headers: {
          Origin: origin,
          Accept: "application/json",
          Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
          ...(body
            ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) }
            : {}),
        },
      },
      (res) => {
        for (const cookie of res.headers["set-cookie"] || []) {
          const pair = cookie.split(";", 1)[0];
          const index = pair.indexOf("=");
          cookies.set(pair.slice(0, index), pair.slice(index + 1));
        }
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          text += chunk;
        });
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(text) });
          } catch {
            reject(Error(`Non-JSON ${method} ${pathname}: HTTP ${res.statusCode}`));
          }
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(profile.twoVM ? 120000 : 15000, () =>
      req.destroy(Error("Course HTTPS request timed out")),
    );
    req.end(body);
  });
}
const release = await request("GET", "/release.json");
assert.equal(release.status, 200);
assert.equal(release.data.version, JSON.parse(await readFile("package.json", "utf8")).version);
assert.equal(
  release.data.revision,
  run("git", ["rev-parse", "HEAD"]).stdout.trim(),
  "Served frontend must be the exact built source revision",
);
let continuity = { previous_release_checked: false };
if (previousContinuity) {
  cookies = new Map(previousContinuity.cookies);
  const previousSession = await request("GET", "/api/v1/session");
  assert.equal(previousSession.status, 200);
  assert.ok(
    previousSession.data.account?.id === previousContinuity.account_id,
    "The previous application session must remain authenticated",
  );
  const previousProject = await request(
    "GET",
    "/api/v1/projects/" + encodeURIComponent(previousContinuity.project_id),
  );
  assert.equal(previousProject.status, 200);
  assert.equal(previousProject.data.project.id, previousContinuity.project_id);
  assert.equal(previousProject.data.project.title, previousContinuity.project_title);
  const servingPods = JSON.parse(
    kube(["get", "pods", "-l", "app=mesh,component=api", "-o", "json"]),
  ).items.filter((pod) => {
    return (
      !pod.metadata.deletionTimestamp &&
      pod.status.conditions?.some(
        (condition) => condition.type === "Ready" && condition.status === "True",
      )
    );
  });
  assert.ok(servingPods.length > 0, "A Ready API must read the previous release's file");
  for (const pod of servingPods) {
    assert.equal(
      kube(["exec", pod.metadata.name, "--", "cat", previousContinuity.file_path]).trim(),
      previousContinuity.marker,
      "The previous release's file must remain intact",
    );
  }
  continuity = {
    previous_release_checked: true,
    previous_release: {
      version: previousContinuity.release.version,
      revision: previousContinuity.release.revision,
    },
    revision_changed: previousContinuity.release.revision !== release.data.revision,
    version_changed: previousContinuity.release.version !== release.data.version,
    project_id: previousContinuity.project_id,
    previous_session_preserved: true,
    previous_project_preserved: true,
    previous_file_preserved: true,
  };
  cookies = new Map();
}

const session = await request("GET", "/api/v1/session");
assert.equal(session.status, 200);
csrf = session.data.csrf_token;
assert.ok(csrf);
const marker = randomUUID();
const registration = await request("POST", "/api/v1/accounts", {
  account: {
    email: `course-${marker}@example.test`,
    display_name: "Course acceptance",
    persona: "client",
    password: randomBytes(32).toString("hex"),
  },
});
assert.equal(registration.status, 200, "Register independent course account");
assert.ok(
  typeof registration.data.account?.id === "string",
  "Registration must identify the account",
);
csrf = registration.data.csrf_token;
const input = {
  title: `Kubernetes acceptance ${marker}`,
  description:
    "Demonstrate authenticated project creation and persistence in the course namespace.",
  category: "Дизайн",
  budget_minor: 5000000,
  currency: "RUB",
  deadline: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  expected_result: "Project remains readable after an API pod is replaced.",
  deliverables: ["Working deployment"],
  requirements: ["HTTPS"],
  skills: ["DevOps"],
  reference_urls: [],
};
const key = randomUUID();
const created = await request("POST", "/api/v1/projects", { project: input }, key);
assert.equal(created.status, 201, "Authenticated project creation");
const duplicate = await request("POST", "/api/v1/projects", { project: input }, key);
assert.equal(duplicate.status, 201);
assert.equal(duplicate.data.id, created.data.id, "Idempotent request must reuse the project");
const before = JSON.parse(
  kube(["get", "pods", "-l", "app=mesh,component=api", "-o", "json"]),
).items;
assert.equal(before.length, 2);
const filePath = `/app/storage/course-acceptance-${marker}`;
kube([
  "exec",
  before[0].metadata.name,
  "--",
  "sh",
  "-c",
  `umask 077; printf '%s' '${marker}' > '${filePath}'`,
]);
for (const pod of before) {
  assert.equal(
    kube(["exec", pod.metadata.name, "--", "cat", filePath]).trim(),
    marker,
    "Both API replicas must read the same stored file",
  );
}
if (profile.twoVM) {
  assert.equal(
    new Set(before.map((p) => p.spec.nodeName)).size,
    2,
    "API replicas must serve from both guests",
  );
}
kube(["delete", "pod", before[0].metadata.name, "--wait=true"]);
kube(["rollout", "status", "deployment/mesh-api", `--timeout=${profile.timeout}s`], {
  timeout: (profile.timeout + 60) * 1000,
});
const after = JSON.parse(kube(["get", "pods", "-l", "app=mesh,component=api", "-o", "json"])).items;
assert.equal(after.length, 2);
if (profile.twoVM) {
  assert.equal(
    new Set(after.map((pod) => pod.spec.nodeName)).size,
    2,
    "API replicas must remain on both guests after pod replacement",
  );
}
for (const pod of after) {
  assert.equal(
    kube(["exec", pod.metadata.name, "--", "cat", filePath]).trim(),
    marker,
    "Shared files must survive API replacement",
  );
}
assert.ok(after.some((pod) => !before.some((old) => old.metadata.uid === pod.metadata.uid)));
await waitFor(async () => {
  const read = await request("GET", "/api/v1/projects/" + created.data.id);
  assert.equal(read.status, 200);
  assert.equal(read.data.project.title, input.title);
  assert.equal(read.data.project.id, created.data.id);
}, "Project persisted after API pod replacement");
const nextContinuity = {
  schema_version: 1,
  checked_at: new Date().toISOString(),
  context: profile.context,
  origin,
  release: { version: release.data.version, revision: release.data.revision },
  account_id: registration.data.account.id,
  project_id: created.data.id,
  project_title: input.title,
  file_path: filePath,
  marker,
  cookies: [...cookies],
};
const pendingContinuity = continuityFile + `.pending-${process.pid}`;
await writeFile(pendingContinuity, JSON.stringify(nextContinuity), { mode: 0o600 });
await rename(pendingContinuity, continuityFile);
await evidence(profile.twoVM ? "kubernetes-two-vm-application" : "kubernetes-application", {
  environment: profile.description,
  context: profile.context,
  served_release: release.data,
  shared_file_survived_replacement: true,
  api_nodes: [...new Set(after.map((p) => p.spec.nodeName))],
  project_id: created.data.id,
  continuity,
  checks: [
    "Verified HTTPS chain and hostname",
    "CSRF-protected registration",
    "Authenticated project creation",
    "Idempotent POST",
    "Replacement of one API pod",
    "Existing session and project remain readable",
  ],
  api_pods_before: before.map((pod) => pod.metadata.uid),
  api_pods_after: after.map((pod) => pod.metadata.uid),
  scope:
    "Synthetic accounts, projects and small file markers are retained for release continuity checks. Session cookies remain only in the ignored private runtime directory.",
});
console.log("Course Kubernetes application and API pod replacement passed.");
