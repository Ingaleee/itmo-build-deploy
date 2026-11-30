import assert from "node:assert/strict";
import https from "node:https";
import { readFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import { evidence, requireCourseRoot, run, waitFor } from "./common.mjs";

import { clusterProfile, requireCluster, courseTool } from "./cluster-profile.mjs";

await requireCourseRoot();
const profile = clusterProfile();
await requireCluster(profile);
const ca = await readFile(profile.certificate);
const origin = profile.origin;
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
const kubectl = courseTool("kubectl");
const kube = (args) =>
  run(kubectl, [
    "--kubeconfig",
    profile.kubeconfig,
    "--context",
    profile.context,
    "-n",
    profile.namespace,
    ...args,
  ]).stdout;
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
for (const pod of before)
  assert.equal(
    kube(["exec", pod.metadata.name, "--", "cat", filePath]).trim(),
    marker,
    "Both API replicas must read the same stored file",
  );
if (profile.twoVM)
  assert.equal(
    new Set(before.map((p) => p.spec.nodeName)).size,
    2,
    "API replicas must serve from both guests",
  );
kube(["delete", "pod", before[0].metadata.name, "--wait=true"]);
kube(["rollout", "status", "deployment/mesh-api", `--timeout=${profile.timeout}s`]);
const after = JSON.parse(kube(["get", "pods", "-l", "app=mesh,component=api", "-o", "json"])).items;
assert.equal(after.length, 2);
for (const pod of after)
  assert.equal(
    kube(["exec", pod.metadata.name, "--", "cat", filePath]).trim(),
    marker,
    "Shared files must survive API replacement",
  );
kube(["exec", after[0].metadata.name, "--", "rm", "--", filePath]);
assert.ok(after.some((pod) => !before.some((old) => old.metadata.uid === pod.metadata.uid)));
await waitFor(async () => {
  const read = await request("GET", "/api/v1/projects/" + created.data.id);
  assert.equal(read.status, 200);
  assert.equal(read.data.project.title, input.title);
  assert.equal(read.data.project.id, created.data.id);
}, "Project persisted after API pod replacement");
await evidence(profile.twoVM ? "kubernetes-two-vm-application" : "kubernetes-application", {
  environment: profile.description,
  context: profile.context,
  served_release: release.data,
  shared_file_survived_replacement: true,
  api_nodes: [...new Set(after.map((p) => p.spec.nodeName))],
  project_id: created.data.id,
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
    "An independent synthetic account and project are retained in the course database for demonstration. Credentials and cookies are omitted.",
});
console.log("Course Kubernetes application and API pod replacement passed.");
