// File checks only. No Docker daemon, WSL, VM or cluster is contacted.
import { readFile, readdir, access } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { parse, parseAllDocuments } from "yaml";
import { requireCourseRoot, run, evidence, parseEnv } from "./common.mjs";
import { validateCompose, validateWorkflow, validateRenderedChart } from "./config-validation.mjs";

await requireCourseRoot();
const checks = [],
  skipped = [];
const full = process.argv.includes("--infrastructure");
function command(name, program, args) {
  const result = run(program, args, { timeout: 120000 });
  checks.push({ name, status: "passed" });
  console.log("PASS " + name);
  return result.stdout;
}
async function files(directory) {
  const items = await readdir(directory, { withFileTypes: true });
  const result = [];
  for (const item of items) {
    if (item.name.startsWith(".")) continue;
    const target = path.join(directory, item.name);
    if (item.isDirectory()) result.push(...(await files(target)));
    else result.push(target);
  }
  return result;
}
const yamlFiles = (await files("infra/course")).filter((f) => /\.ya?ml$/.test(f));
yamlFiles.push(".github/workflows/course.yml", ".gitlab-ci.yml");
for (const file of yamlFiles) {
  for (const doc of parseAllDocuments(await readFile(file, "utf8"), { merge: true })) {
    if (doc.errors.length) throw doc.errors[0];
    doc.toJS();
  }
}
for (const file of (await files("infra/course")).filter((f) => f.endsWith(".json")))
  JSON.parse(await readFile(file, "utf8"));
validateCompose(parse(await readFile("infra/course/compose.yaml", "utf8"), { merge: true }));
validateWorkflow(parse(await readFile(".github/workflows/course.yml", "utf8")));
checks.push({
  name: "YAML/JSON syntax, Compose isolation and CI dependency gates",
  status: "passed",
  yaml_files: yamlFiles.length,
});
for (const file of (await files("scripts/course")).filter((f) => /\.(?:mjs|cjs)$/.test(f)))
  command("Node syntax " + file, process.execPath, ["--check", file]);
for (const script of ["check-contract.mjs", "check-boundaries.mjs"])
  command(script, process.execPath, ["scripts/" + script]);
const tests = (await files("scripts/course")).filter((f) => f.endsWith(".test.mjs"));
command("Release and course regression tests", process.execPath, [
  "--test",
  "scripts/release-state.test.mjs",
  "scripts/release-lock.test.mjs",
  ...tests,
]);
for (const workspace of ["web", "partner"]) {
  command("TypeScript " + workspace, process.execPath, [
    "node_modules/typescript/bin/tsc",
    "--noEmit",
    "-p",
    "apps/" + workspace + "/tsconfig.json",
  ]);
}
command("Git diff whitespace", "git", ["diff", "--check"]);

const optionalTools = {
  helm: process.platform === "win32" ? ".cache/tools/helm/windows-amd64/helm.exe" : "helm",
  actionlint:
    process.platform === "win32" ? ".cache/tools/actionlint/actionlint.exe" : "actionlint",
  terraform: process.platform === "win32" ? ".cache/tools/terraform/terraform.exe" : "terraform",
};
for (const [tool, executable] of Object.entries(optionalTools)) {
  let available = false;
  if (executable.includes("/"))
    available = await access(executable, constants.F_OK).then(
      () => true,
      () => false,
    );
  else {
    try {
      available =
        run(executable, [tool === "actionlint" ? "-version" : "version"], { allowFailure: true })
          .status === 0;
    } catch {}
  }
  if (!available) {
    assert.ok(!full, `Install ${tool} before --infrastructure; see RUNBOOK.md`);
    skipped.push(tool);
    continue;
  }
  if (tool === "terraform" && !full) {
    const initialized = await access("infra/course/terraform/.terraform").then(
      () => true,
      () => false,
    );
    if (!initialized) {
      skipped.push("terraform (provider not initialized)");
      continue;
    }
  }
  if (tool === "helm") {
    const digest = "a".repeat(64); // Schema fixtures: not real published images.
    const settings = [
      "--set-string",
      `images.api=ghcr.io/ingaleee/itmo-build-deploy-api@sha256:${digest}`,
      "--set-string",
      `images.web=ghcr.io/ingaleee/itmo-build-deploy-web@sha256:${digest}`,
      "--set",
      "files.existingClaim=course-files",
      "--set",
      "publicOrigin=https://itmo-build-deploy.localhost:3443",
      "--set",
      "migration.enabled=true",
      "--set",
      "ingress.enabled=true",
      "--set",
      "ingress.className=traefik",
      "--set",
      "networkPolicy.enabled=true",
    ];
    command("Helm lint (synthetic digests)", executable, ["lint", "infra/helm/mesh", ...settings]);
    const rendered = command("Helm render (synthetic digests)", executable, [
      "template",
      "mesh",
      "infra/helm/mesh",
      ...settings,
    ]);
    const objects = parseAllDocuments(rendered)
      .map((doc) => {
        if (doc.errors.length) throw doc.errors[0];
        return doc.toJS();
      })
      .filter(Boolean);
    validateRenderedChart(objects);
    const twoVM = command("Helm two-node profile", executable, [
      "template",
      "mesh",
      "infra/helm/mesh",
      ...settings,
      "--values",
      "infra/course/kubernetes-two-vm/values-compact.yaml",
      "--set",
      "topologySpread.enabled=true",
      "--set",
      "probes.startupPeriodSeconds=10",
      "--set",
      "probes.startupFailureThreshold=120",
      "--set",
      "probes.timeoutSeconds=10",
    ]);
    const compactObjects = parseAllDocuments(twoVM)
      .map((doc) => doc.toJS())
      .filter(Boolean);
    validateRenderedChart(compactObjects, { twoVM: true });
    const crossRevisionPlacement = structuredClone(compactObjects);
    const apiPlacement = crossRevisionPlacement.find(
      (object) => object.kind === "Deployment" && object.metadata.name === "mesh-api",
    ).spec.template.spec.topologySpreadConstraints[0];
    delete apiPlacement.matchLabelKeys;
    assert.throws(
      () => validateRenderedChart(crossRevisionPlacement, { twoVM: true }),
      /pod-template-hash/,
      "The former cross-revision placement rule must fail the two-node gate",
    );
    const compactWorker = compactObjects.find(
      (o) => o.kind === "Deployment" && o.metadata.name === "mesh-worker",
    );
    assert.ok(
      compactWorker.spec.template.spec.containers[0].env.some(
        (e) => e.name === "SOLID_QUEUE_SUPERVISOR_MODE" && e.value === "async",
      ),
    );
    const queueProfile = parse(
      await readFile("apps/api/config/queue.course.yml", "utf8"),
    ).production;
    assert.deepEqual(queueProfile.workers.flatMap((worker) => worker.queues).sort(), [
      "critical",
      "default",
      "events",
      "files",
    ]);
    assert.throws(
      () => validateRenderedChart(objects, { twoVM: true }),
      "The single-node fixture must not pass the two-node gate",
    );

    checks.push({
      name: "Rendered Kubernetes probes, digest refs, Secrets and HTTPS routing",
      status: "passed",
    });
  } else if (tool === "terraform") {
    command("Terraform QEMU configuration validate", executable, [
      "-chdir=infra/course/terraform",
      "validate",
    ]);
    const initialized = await access("infra/course/kubernetes-two-vm/terraform/.terraform").then(
      () => true,
      () => false,
    );
    if (initialized) {
      command("Terraform two-node configuration validate", executable, [
        "-chdir=infra/course/kubernetes-two-vm/terraform",
        "validate",
      ]);
      command("Terraform two-node positive and negative plans", executable, [
        "-chdir=infra/course/kubernetes-two-vm/terraform",
        "test",
        "-no-color",
      ]);
    } else skipped.push("two-node Terraform provider (not initialized)");
  } else command("GitHub workflows actionlint", executable, ["-shellcheck="]);
}
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
for (const file of [
  "scripts/ci-tools.sh",
  "infra/course/vm-entrypoint.sh",
  "scripts/course/registry-certificates.sh",
  "scripts/course/setup-rootless-ci.sh",
])
  command("Shell syntax " + file, bash, ["-n", file]);
const publishable = run("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
  .stdout.split("\0")
  .filter(Boolean);
const secrets = [];
try {
  const env = parseEnv(await readFile(".env.course", "utf8"));
  for (const [key, value] of Object.entries(env))
    if (/PASSWORD|SECRET|TOKEN/.test(key) && value.length >= 16) secrets.push(value);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
try {
  secrets.push((await readFile(".cache/course/gitverse-token", "utf8")).trim());
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
for (const role of ["publish", "pull"]) {
  try {
    const credentials = JSON.parse(
      (await readFile(`.cache/course/gitlab/registry-${role}.json`, "utf8")).replace(/^\uFEFF/, ""),
    );
    assert.equal(typeof credentials.token, "string", "Invalid local Registry token file");
    secrets.push(credentials.token);
  } catch (error) {
    if (error instanceof SyntaxError) throw Error(`Invalid local ${role} Registry credential JSON`);
    if (error.code !== "ENOENT") throw error;
  }
}
for (const filename of publishable) {
  const data = await readFile(filename).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!data) continue; // A tracked deletion is not part of the publishable tree.
  assert.ok(
    !/-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----\r?\n[A-Za-z0-9+/=\r\n]{40,}\r?\n-----END/.test(
      data.toString(),
    ),
    "Private key material in " + filename,
  );
  for (const secret of secrets.filter((s) => s.length >= 16))
    assert.ok(!data.includes(Buffer.from(secret)), "Runtime credential in " + filename);
}
checks.push({
  name: "Private course credentials excluded from publishable files",
  status: "passed",
});
await evidence("static", {
  environment: "Native file and unit checks; no infrastructure execution",
  checks,
  skipped,
  scope:
    "No Docker, Ubuntu guest, Ansible apply, live Kubernetes, scrape, log ingestion or remote CI success is established.",
});
console.log(
  `Passed ${checks.length} checks; optional tools skipped: ${skipped.join(", ") || "none"}.`,
);
