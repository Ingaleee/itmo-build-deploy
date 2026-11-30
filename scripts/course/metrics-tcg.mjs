import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { evidence, requireCourseRoot, run, waitFor } from "./common.mjs";
import { twoVMNodes, twoVMAddresses } from "./two-vm-acceptance.mjs";

export async function configureMetricsTCG() {
  await requireCourseRoot();
  const config = ".cache/course/kubernetes-two-vm/kubeconfig.local";
  const context = "itmo-build-deploy-two-vm";
  const credentials = parse(await readFile(config, "utf8"));
  assert.equal(credentials["current-context"], context);
  assert.equal(credentials.clusters[0].cluster.server, "https://127.0.0.1:3464");
  const client = process.platform === "win32" ? ".cache/tools/kubectl/kubectl.exe" : "kubectl";
  const kube = (args, input) =>
    run(
      client,
      [
        "--kubeconfig",
        config,
        "--context",
        context,
        "--request-timeout=60s",
        "-n",
        "kube-system",
        ...args,
      ],
      { input, timeout: 1500000 },
    );
  const nodes = JSON.parse(kube(["get", "--raw=/api/v1/nodes"]).stdout).items;
  assert.equal(nodes.length, 2);
  for (let i = 0; i < 2; i++) {
    const node = nodes.find((n) => n.metadata.name === twoVMNodes[i]);
    assert.equal(node.metadata.labels["itmo-build-deploy/cluster"], "two-vm");
    assert.ok(
      node.status.addresses.some((a) => a.type === "InternalIP" && a.address === twoVMAddresses[i]),
    );
    assert.ok(node.status.conditions.some((c) => c.type === "Ready" && c.status === "True"));
  }
  const deployment = JSON.parse(kube(["get", "deployment", "metrics-server", "-o", "json"]).stdout);
  const container = deployment.spec.template.spec.containers.find(
    (c) => c.name === "metrics-server",
  );
  assert.ok(
    container && /^rancher\/mirrored-metrics-server:/.test(container.image),
    "Expected the K3s packaged metrics-server",
  );
  const args = container.args.filter(
    (arg) => !/^--(?:metric-resolution|kubelet-request-timeout)=/.test(arg),
  );
  args.push("--metric-resolution=60s", "--kubelet-request-timeout=30s");
  const patch = {
    spec: {
      template: {
        spec: {
          containers: [
            {
              name: "metrics-server",
              args,
              env: [{ name: "GODEBUG", value: "tlsmlkem=0" }],
              readinessProbe: { timeoutSeconds: 10, periodSeconds: 15 },
              livenessProbe: { timeoutSeconds: 10, periodSeconds: 15 },
              startupProbe: {
                httpGet: { path: "/livez", port: "https", scheme: "HTTPS" },
                timeoutSeconds: 10,
                periodSeconds: 15,
                failureThreshold: 40,
              },
            },
          ],
        },
      },
    },
  };
  kube([
    "patch",
    "deployment",
    "metrics-server",
    "--type=strategic",
    "--patch",
    JSON.stringify(patch),
  ]);
  kube(["rollout", "status", "deployment/metrics-server", "--timeout=1200s"]);
  const metrics = await waitFor(
    () => {
      const data = JSON.parse(kube(["get", "--raw=/apis/metrics.k8s.io/v1beta1/nodes"]).stdout);
      assert.deepEqual(data.items.map((item) => item.metadata.name).sort(), [...twoVMNodes].sort());
      for (const item of data.items) {
        assert.ok(item.usage.cpu && item.usage.memory);
        assert.ok(
          Math.abs(Date.now() - Date.parse(item.timestamp)) < 300000,
          "Node metrics must be fresh",
        );
      }
      return data.items;
    },
    "Fresh metrics from both emulated nodes are required",
    40,
    15000,
  );
  await evidence("kubernetes-node-metrics", {
    environment: "Two Ubuntu QEMU/TCG guests",
    resolution_seconds: 60,
    kubelet_timeout_seconds: 30,
    probe_timeout_seconds: 10,
    startup_window_seconds: 600,
    tls_key_agreement: "Classical TLS via GODEBUG=tlsmlkem=0; CA validation retained",
    nodes: metrics.map((item) => ({
      name: item.metadata.name,
      timestamp: item.timestamp,
      usage: item.usage,
    })),
    scope:
      "Metrics API returns fresh CPU and memory samples for both guest nodes; these are guest metrics, not physical Windows CPU/RAM.",
  });
  console.log("PASS fresh node metrics for both Ubuntu guests");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await configureMetricsTCG();
