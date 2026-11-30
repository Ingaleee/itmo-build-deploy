import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { run } from "./common.mjs";

export function clusterProfile(env = process.env) {
  const kind = env.COURSE_CLUSTER_PROFILE || "k3d";
  assert.ok(["k3d", "two-vm"].includes(kind), "Choose k3d or two-vm explicitly");
  const twoVM = kind === "two-vm";
  const cache = path.resolve(
    env.COURSE_RUNTIME_DIR || (twoVM ? ".cache/course/kubernetes-two-vm" : ".cache/course"),
  );
  return {
    kind,
    twoVM,
    namespace: "itmo-build-deploy-course",
    context: twoVM ? "itmo-build-deploy-two-vm" : "k3d-itmo-build-deploy-course",
    kubeconfig: path.resolve(env.COURSE_KUBECONFIG || path.join(cache, "kubeconfig.local")),
    cache,
    certificate: path.join(cache, "kubernetes.crt"),
    key: path.join(cache, "kubernetes.key"),
    origin: "https://itmo-build-deploy.localhost:3443",
    address: env.COURSE_HTTPS_ADDRESS || "127.0.0.1",
    timeout: twoVM ? 1200 : 300,
    description: twoVM
      ? "Two independent Ubuntu QEMU guests / K3s"
      : "Single-node k3d course cluster",
  };
}

export function courseTool(name) {
  if (process.platform !== "win32") return name;
  const root = path.resolve(process.env.COURSE_TOOLS_DIR || ".cache/tools");
  const files = {
    kubectl: "kubectl/kubectl.exe",
    helm: "helm/windows-amd64/helm.exe",
    terraform: "terraform/terraform.exe",
    k3d: "k3d/k3d.exe",
  };
  assert.ok(files[name], "Unknown infrastructure tool");
  return path.join(root, files[name]);
}

export async function requireCluster(profile) {
  const config = parse(await readFile(profile.kubeconfig, "utf8"));
  const context = config.contexts?.find((c) => c.name === profile.context)?.context;
  assert.ok(context, "The named course context is missing");
  const server = config.clusters?.find((c) => c.name === context.cluster)?.cluster.server;
  assert.ok(
    server &&
      !config.clusters.find((c) => c.name === context.cluster).cluster["insecure-skip-tls-verify"],
    "Cluster TLS verification must remain enabled",
  );
  if (profile.twoVM)
    assert.ok(
      ["https://127.0.0.1:3464", "https://172.29.240.11:6443"].includes(server),
      "Unexpected two-VM endpoint",
    );
  else assert.match(server, /^https:\/\/(?:127\.0\.0\.1|0\.0\.0\.0):3444$/);
  const client = courseTool("kubectl");
  const nodes = JSON.parse(
    run(client, [
      "--kubeconfig",
      profile.kubeconfig,
      "--context",
      profile.context,
      "get",
      "nodes",
      "-o",
      "json",
    ]).stdout,
  ).items;
  if (profile.twoVM) {
    assert.deepEqual(nodes.map((n) => n.metadata.name).sort(), [
      "itmo-build-deploy-vm1",
      "itmo-build-deploy-vm2",
    ]);
    assert.equal(new Set(nodes.map((n) => n.status.nodeInfo.machineID)).size, 2);
  } else assert.ok(nodes.every((n) => n.metadata.name.startsWith("k3d-itmo-build-deploy-course-")));
  for (const node of nodes)
    assert.ok(
      node.status.conditions.some((c) => c.type === "Ready" && c.status === "True"),
      `${node.metadata.name} is not Ready`,
    );
  return nodes;
}
