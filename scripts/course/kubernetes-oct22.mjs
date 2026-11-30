import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse, parseAllDocuments } from "yaml";
import { evidence, requireCourseRoot, run, waitFor } from "./common.mjs";
import { twoVMNodes, twoVMAddresses } from "./two-vm-acceptance.mjs";
import { guest } from "./vm-access.mjs";
import { preparePracticeImages } from "./prepare-oct22-guests.mjs";
import { configureMetricsTCG } from "./metrics-tcg.mjs";

await requireCourseRoot();
const action = process.argv[2] || "all";
assert.ok(["dashboard", "replicaset", "all"].includes(action));
const cache = path.resolve(".cache/course/kubernetes-two-vm");
const config = path.join(cache, "kubeconfig.local");
const context = "itmo-build-deploy-two-vm";
const manifests = "infra/course/kubernetes-oct22";
const client = process.platform === "win32" ? ".cache/tools/kubectl/kubectl.exe" : "kubectl";
const credentials = parse(await readFile(config, "utf8"));
assert.equal(credentials["current-context"], context);
assert.equal(credentials.clusters[0].cluster.server, "https://127.0.0.1:3464");
const redactions = [];
const kube = (ns, args, input, allowFailure = false) =>
  run(
    client,
    ["--kubeconfig", config, "--context", context, "--request-timeout=60s", "-n", ns, ...args],
    { input, allowFailure, secrets: redactions, timeout: 1500000 },
  );
const apply = (ns, obj) => kube(ns, ["apply", "-f", "-"], JSON.stringify(obj));
const bootIDs = [];
let agentBootstrapRestarted = false;
for (const [index, vm] of ["vm1", "vm2"].entries()) {
  console.log(`Waiting for the current ${vm} boot and Kubernetes service`);
  const service = index === 0 ? "k3s" : "k3s-agent";
  if (vm === "vm2") {
    await waitFor(() => assert.equal(kube(context, ["get", "--raw=/readyz"]).stdout.trim(), "ok"), "Control-plane API must be ready before the agent bootstrap", 60, 5000);
    const bootstrap = guest(vm, `test "$(hostname)" = ${twoVMNodes[index]}\ntest "$(systemd-detect-virt)" = qemu\nif systemctl is-active --quiet k3s-agent; then echo active; else sudo systemctl restart --no-block k3s-agent; echo restarted; fi\n`, {timeout: 90000});
    agentBootstrapRestarted = bootstrap.stdout.trim() === "restarted";
  }
  bootIDs.push(
    await waitFor(
      () =>
        guest(
          vm,
          `test "$(hostname)" = ${twoVMNodes[index]}\nsystemctl is-active --quiet ${service}\ntest -S /run/k3s/containerd/containerd.sock\ncat /proc/sys/kernel/random/boot_id\n`,
          { timeout: 60000 },
        ).stdout.trim(),
      `${vm} Kubernetes service has not finished booting`,
      60,
      5000,
    ),
  );
}
await waitFor(
  () => {
    const nodes = JSON.parse(kube(context, ["get", "nodes", "-o", "json"]).stdout).items;
    assert.equal(nodes.length, 2, "The October 15 two-machine cluster must be installed first");
    for (let index = 0; index < 2; index++) {
      const node = nodes.find((n) => n.metadata.name === twoVMNodes[index]);
      assert.ok(node && node.metadata.labels["itmo-build-deploy/cluster"] === "two-vm");
      assert.ok(
        node.status.addresses.some(
          (a) => a.type === "InternalIP" && a.address === twoVMAddresses[index],
        ),
      );
      assert.equal(
        node.status.nodeInfo.bootID,
        bootIDs[index],
        "Refusing Ready data from a previous guest boot",
      );
      assert.ok(node.status.conditions.some((c) => c.type === "Ready" && c.status === "True"));
    }
  },
  "Both current guest boots must be registered and Ready",
  60,
  5000,
);

await preparePracticeImages();

if (action === "dashboard" || action === "all") {
  await configureMetricsTCG();
  const namespace = "itmo-build-deploy-dashboard";
  for (const filename of ["dashboard.yaml", "dashboard-access.yaml"]) {
    const documents = parseAllDocuments(await readFile(`${manifests}/${filename}`, "utf8"));
    for (const document of documents) {
      assert.equal(document.errors.length, 0);
      const object = document.toJS();
      if (!object) continue;
      assert.ok(!object.metadata.namespace || object.metadata.namespace === namespace);
      if (object.kind === "Namespace") assert.equal(object.metadata.name, namespace);
      if (object.kind.startsWith("Cluster"))
        assert.ok(object.metadata.name.startsWith("itmo-build-deploy-"));
      apply(namespace, object);
    }
  }
  for (const deployment of ["kubernetes-dashboard", "dashboard-metrics-scraper"])
    kube(namespace, ["rollout", "status", `deployment/${deployment}`, "--timeout=1200s"]);
  const formerAdmin = kube(namespace, [
    "get",
    "clusterrolebinding",
    "itmo-build-deploy-dashboard-admin",
    "--ignore-not-found",
    "-o",
    "json",
  ]);
  if (formerAdmin.stdout.trim()) {
    const binding = JSON.parse(formerAdmin.stdout);
    assert.equal(binding.roleRef.name, "cluster-admin");
    assert.equal(binding.subjects.length, 1);
    assert.equal(binding.subjects[0].name, "admin-user");
    assert.equal(binding.subjects[0].namespace, namespace);
    kube(namespace, ["delete", "clusterrolebinding", "itmo-build-deploy-dashboard-admin"]);
    kube(namespace, ["delete", "serviceaccount", "admin-user", "--ignore-not-found"]);
  }
  const subject = `system:serviceaccount:${namespace}:dashboard-viewer`;
  const accessChecks = [];
  for (const [verb, resource, expected] of [
    ["list", "nodes", true],
    ["list", "replicasets.apps", true],
    ["get", "secrets", false],
    ["create", "deployments.apps", false],
  ]) {
    const result = kube(
      namespace,
      ["auth", "can-i", verb, resource, "--as", subject],
      undefined,
      true,
    );
    assert.equal(result.stdout.trim(), expected ? "yes" : "no");
    accessChecks.push({ verb, resource, allowed: expected });
  }
  const token = kube(namespace, [
    "create",
    "token",
    "dashboard-viewer",
    "--duration=1h",
  ]).stdout.trim();
  assert.match(token, /^eyJ/);
  redactions.push(token);
  await mkdir(cache, { recursive: true });
  await writeFile(path.join(cache, "dashboard-token"), token + "\n", { mode: 0o600 });
  const pods = JSON.parse(kube(namespace, ["get", "pods", "-o", "json"]).stdout).items;
  assert.equal(pods.filter((p) => !p.metadata.deletionTimestamp).length, 2);
  assert.ok(pods.every((p) => p.status.containerStatuses?.every((c) => c.ready)));
  const metrics = kube(
    namespace,
    ["get", "--raw=/apis/metrics.k8s.io/v1beta1/nodes"],
    undefined,
    true,
  );
  await evidence("kubernetes-dashboard", {
    assignment_date: "2026-10-22",
    environment: "Two independent Ubuntu QEMU guests / K3s",
    namespace,
    version: "v2.7.0",
    agent_bootstrap_restarted: agentBootstrapRestarted,
    ready_pods: pods.map((p) => ({ name: p.metadata.name, node: p.spec.nodeName, ready: true })),
    token_created: true,
    token_duration: "1h",
    token_file_ignored: true,
    human_access: "Read-only viewer; Secrets read and workload mutation explicitly denied",
    access_checks: accessChecks,
    former_admin_sample_revoked: true,
    metrics_api_available: metrics.status === 0,
    scope:
      "Dashboard and scraper workloads are Ready; the viewer token is read-only, with Secrets access and deployment creation denied. Browser login and UI resource display require the separate UI check.",
  });
  console.log(
    "Dashboard workloads Ready. Token saved only in ignored cache; start dashboard-port-forward.ps1 to open the UI.",
  );
}

if (action === "replicaset" || action === "all") {
  const namespace = "itmo-build-deploy-replicaset";
  apply(namespace, { apiVersion: "v1", kind: "Namespace", metadata: { name: namespace } });
  const manifest = parse(await readFile(`${manifests}/nginx-replicaset.yaml`, "utf8"));
  assert.equal(manifest.kind, "ReplicaSet");
  assert.equal(manifest.metadata.namespace, namespace);
  assert.equal(manifest.spec.replicas, 3);
  apply(namespace, manifest);
  const snapshot = (count, excludedUID, requireSpread = true) => {
    const rs = JSON.parse(kube(namespace, ["get", "rs", "nginx-replicaset", "-o", "json"]).stdout);
    const pods = JSON.parse(
      kube(namespace, ["get", "pods", "-l", "app=nginx", "-o", "json"]).stdout,
    ).items.filter((p) => !p.metadata.deletionTimestamp);
    assert.equal(pods.length, count);
    assert.equal(rs.status.readyReplicas, count);
    assert.equal(rs.status.observedGeneration, rs.metadata.generation);
    assert.ok(pods.every((p) => p.status.containerStatuses?.every((c) => c.ready)));
    assert.ok(
      pods.every((p) =>
        p.metadata.ownerReferences.some((o) => o.uid === rs.metadata.uid && o.controller),
      ),
    );
    if (excludedUID) assert.ok(!pods.some((p) => p.metadata.uid === excludedUID));
    if (requireSpread) assert.equal(
      new Set(pods.map((p) => p.spec.nodeName)).size,
      2,
      "Replicas must run across both machines",
    );
    return {
      replicas: count,
      replicaset_uid: rs.metadata.uid,
      pods: pods.map((p) => ({
        name: p.metadata.name,
        uid: p.metadata.uid,
        node: p.spec.nodeName,
        ip: p.status.podIP,
        ready: true,
      })),
    };
  };
  let initial = await waitFor(
    () => snapshot(3, undefined, false),
    "Three nginx pods did not become Ready",
    100,
    5000,
  );
  let preparationRebalanced = false;
  if (new Set(initial.pods.map(pod => pod.node)).size === 1) {
    console.log("Rebalancing existing replicas before the recovery test");
    const crowded = initial.pods[0];
    kube(namespace, ["delete", "pod", crowded.name, "--wait=true", "--timeout=180s"]);
    initial = await waitFor(() => snapshot(3, crowded.uid), "Initial replicas did not spread over both Ready nodes", 100, 5000);
    preparationRebalanced = true;
  }
  const deleted = initial.pods[0];
  console.log(`Three pods Ready. Deleting ${deleted.name} to test ReplicaSet recovery`);
  kube(namespace, ["delete", "pod", deleted.name, "--wait=true", "--timeout=180s"]);
  const recovered = await waitFor(
    () => snapshot(3, deleted.uid),
    "ReplicaSet did not replace the deleted pod",
    100,
    5000,
  );
  const replacement = recovered.pods.find((p) => !initial.pods.some((old) => old.uid === p.uid));
  assert.ok(replacement, "A distinct replacement pod UID is required");
  kube(namespace, ["scale", "replicaset", "nginx-replicaset", "--replicas=5"]);
  const scaled = await waitFor(
    () => snapshot(5),
    "ReplicaSet did not scale to five Ready pods",
    100,
    5000,
  );
  const probes = JSON.parse(
    kube(context, ["get", "pods", "-l", "app=itmo-build-deploy-network-probe", "-o", "json"])
      .stdout,
  ).items;
  assert.ok(probes.length > 0, "Run the two-VM network acceptance first");
  const http = [];
  for (const pod of scaled.pods) {
    const body = kube(context, [
      "exec",
      probes[0].metadata.name,
      "--",
      "wget",
      "-T",
      "30",
      "-qO-",
      `http://${pod.ip}/`,
    ]).stdout;
    assert.ok(body.includes("Welcome to nginx!"));
    http.push({ pod: pod.name, http_responded: true });
  }
  await evidence("kubernetes-replicaset", {
    assignment_date: "2026-10-22",
    namespace,
    environment: "Two independent Ubuntu QEMU guests / K3s",
    initial,
    preparation_rebalanced: preparationRebalanced,
    deleted,
    recovered,
    replacement,
    scaled,
    http,
    source: "ReplicaSet (Практика).docx and nginx-replicaset.yaml supplied 2026-10-22",
    scope:
      "Actual 3 Ready nginx replicas, deletion and recovery with a new pod UID, scaling to 5 Ready replicas across two nodes, and HTTP from all five pods. Five replicas remain for demonstration.",
  });
  console.log(
    "PASS ReplicaSet: 3 Ready, deleted pod replaced, 5 Ready, nginx HTTP verified on all five pods",
  );
}
