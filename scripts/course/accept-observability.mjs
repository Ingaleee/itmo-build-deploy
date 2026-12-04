import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import {
  requireCourseRoot,
  run,
  waitFor,
  parseEnv,
  project,
  composeArgs,
  evidence,
} from "./common.mjs";

import { clusterProfile, requireCluster, courseTool } from "./cluster-profile.mjs";
import { requireNodeSamples } from "./cluster-metrics.mjs";
await requireCourseRoot();
const profile = clusterProfile();
const kubernetes = process.argv.includes("--kubernetes");
const testAlert = process.argv.includes("--test-alert");
const nodes = kubernetes ? await requireCluster(profile) : [];
const kubectl = courseTool("kubectl");
const kubeArgs = ["--kubeconfig", profile.kubeconfig, "--context", profile.context, "-n", project];
const kube = (args, options) => run(kubectl, [...kubeArgs, ...args], options).stdout;
const forwards = [];
async function json(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200, "Observability HTTP response");
  return response.json();
}
try {
  if (kubernetes) {
    for (const [service, local, remote] of [
      ["prometheus", 34091, 9090],
      ["grafana", 34092, 3000],
      ["alertmanager", 34093, 9093],
      ["loki", 34094, 3100],
    ]) {
      const child = spawn(
        kubectl,
        [
          ...kubeArgs,
          "port-forward",
          "--address=127.0.0.1",
          `service/course-${service}`,
          `${local}:${remote}`,
        ],
        { stdio: "ignore" },
      );
      child.on("error", () => {});
      forwards.push(child);
    }
  }
  const prometheus = "http://127.0.0.1:34091";
  const grafana = "http://127.0.0.1:34092";
  const alertmanager = "http://127.0.0.1:34093";
  const loki = "http://127.0.0.1:34094";
  const targets = await waitFor(
    async () => {
      const response = await json(prometheus + "/api/v1/targets");
      assert.equal(response.status, "success");
      const api = response.data.activeTargets.filter(
        (target) => target.labels.job === "course-api",
      );
      assert.ok(
        api.length && api.every((target) => target.health === "up"),
        "Course API target is not UP",
      );
      return api.map((target) => ({ job: target.labels.job, health: target.health }));
    },
    "Prometheus scrape",
    60,
  );
  const metrics = [];
  const expressions = ['up{job="course-api"}', "mesh_outbox_pending", "mesh_outbox_oldest_seconds"];
  if (kubernetes)
    expressions.push(
      'up{job="course-node"}',
      "node_memory_MemAvailable_bytes",
      "node_cpu_seconds_total",
      'node_filesystem_avail_bytes{mountpoint="/",fstype!~"tmpfs|overlay"}',
      'kube_node_status_condition{condition="Ready",status="true"}',
      "kube_deployment_status_replicas_available",
    );
  for (const expression of expressions) {
    const response = await waitFor(
      async () => {
        const result = await json(
          prometheus + "/api/v1/query?" + new URLSearchParams({ query: expression }),
        );
        assert.equal(result.status, "success");
        assert.ok(result.data.result.length, "Missing live metric " + expression);
        assert.ok(result.data.result.every((row) => Number.isFinite(Number(row.value[1]))));
        if (expression.startsWith("up{"))
          assert.ok(
            result.data.result.every((row) => row.value[1] === "1"),
            "Target is not UP: " + expression,
          );
        return result;
      },
      expression,
      60,
    );
    if (kubernetes && expression.startsWith("node_"))
      requireNodeSamples(
        response.data.result,
        nodes.map((n) => n.metadata.name),
        expression,
      );
    if (expression.startsWith("kube_node_status_condition")) {
      requireNodeSamples(
        response.data.result,
        nodes.map((n) => n.metadata.name),
        expression,
      );
      assert.ok(response.data.result.every((r) => r.value[1] === "1"));
    }
    metrics.push({
      expression,
      samples: response.data.result.length,
      nodes: [...new Set(response.data.result.map((r) => r.metric.node).filter(Boolean))],
    });
  }
  const env = kubernetes ? {} : parseEnv(await readFile(".env.course", "utf8"));
  const password = kubernetes
    ? Buffer.from(
        JSON.parse(kube(["get", "secret", "course-grafana", "-o", "json"])).data.password,
        "base64",
      ).toString()
    : env.MESH_GRAFANA_ADMIN_PASSWORD;
  assert.ok(password, "Missing independent Grafana password");
  const auth = { authorization: "Basic " + Buffer.from("admin:" + password).toString("base64") };
  const dashboard = await waitFor(
    () => json(grafana + "/api/dashboards/uid/itmo-build-deploy", auth),
    "Grafana dashboard",
    60,
  );
  assert.equal(dashboard.dashboard.uid, "itmo-build-deploy");
  assert.ok(dashboard.dashboard.panels.length >= 4);
  const datasources = await json(grafana + "/api/datasources", auth);
  for (const type of ["prometheus", "loki"])
    assert.ok(
      datasources.some((source) => source.type === type),
      "Missing Grafana datasource " + type,
    );

  const marker = randomUUID();
  const requestPath = "/api/v1/session?course_probe=" + marker;
  if (kubernetes) {
    // Generate the log inside the API pod so no system CA or hostname settings change.
    kube([
      "exec",
      "deployment/mesh-api",
      "--",
      "curl",
      "-fsS",
      "--max-time",
      "10",
      "--header",
      "Host: itmo-build-deploy.localhost",
      "--header",
      "X-Request-Id: " + marker,
      "http://127.0.0.1:3000" + requestPath,
    ]);
  } else {
    const result = await fetch(`http://127.0.0.1:${env.COURSE_WEB_PORT || 3400}${requestPath}`, {
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(result.status, 200);
    await result.arrayBuffer();
  }
  run(process.execPath, [
    "scripts/course/collect-logs.mjs",
    "--once",
    ...(kubernetes ? ["--kubernetes"] : []),
  ]);
  const query = `{project="${env.COMPOSE_PROJECT_NAME || project}",service="api"} |= "${marker}"`;
  const found = await waitFor(
    async () => {
      const response = await json(
        loki +
          "/loki/api/v1/query_range?" +
          new URLSearchParams({ query, limit: "20", since: "10m" }),
      );
      assert.equal(response.status, "success");
      const count = response.data.result.reduce((sum, stream) => sum + stream.values.length, 0);
      assert.ok(count > 0, "Probe request has not appeared in Loki");
      return count;
    },
    "Loki LogQL",
    45,
  );

  let alert = { tested: false };
  if (testAlert) {
    const replicaCount = kubernetes
      ? JSON.parse(kube(["get", "deployment", "mesh-api", "-o", "json"])).spec.replicas
      : undefined;
    try {
      if (kubernetes) kube(["scale", "deployment/mesh-api", "--replicas=0"]);
      else run("docker", [...composeArgs, "stop", "api"]);
      await waitFor(
        async () => {
          const alerts = await json(prometheus + "/api/v1/alerts");
          assert.ok(
            alerts.data.alerts.some(
              (a) => a.labels.alertname === "CourseBackendUnavailable" && a.state === "firing",
            ),
          );
        },
        "Prometheus firing alert",
        120,
      );
      await waitFor(
        async () => {
          const alerts = await json(alertmanager + "/api/v2/alerts");
          assert.ok(
            alerts.some(
              (a) =>
                a.labels.alertname === "CourseBackendUnavailable" && a.status.state === "active",
            ),
          );
        },
        "Alertmanager delivery",
        60,
      );
      alert = {
        tested: true,
        name: "CourseBackendUnavailable",
        prometheus: "firing",
        alertmanager: "active",
      };
    } finally {
      if (kubernetes) {
        kube(["scale", "deployment/mesh-api", "--replicas=" + replicaCount]);
        kube(["rollout", "status", "deployment/mesh-api", `--timeout=${profile.timeout}s`], {
          timeout: (profile.timeout + 60) * 1000,
        });
      } else run("docker", [...composeArgs, "up", "-d", "--wait", "api"]);
    }
    await waitFor(
      async () => {
        const response = await json(
          prometheus + "/api/v1/query?" + new URLSearchParams({ query: 'up{job="course-api"}' }),
        );
        assert.ok(
          response.data.result.length && response.data.result.every((row) => row.value[1] === "1"),
        );
      },
      "API scrape restored",
      60,
    );
    alert.api_restored = true;
  }
  await evidence(
    kubernetes
      ? profile.twoVM
        ? "kubernetes-two-vm-observability-acceptance"
        : "kubernetes-observability-acceptance"
      : "compose-observability-acceptance",
    {
      environment: kubernetes ? profile.description : "Isolated coursework Compose",
      targets,
      metrics,
      dashboard: { uid: dashboard.dashboard.uid, panels: dashboard.dashboard.panels.length },
      log_probe: { marker, matching_records: found },
      alert,
      scope:
        "Live scrape, finite metric samples, provisioned dashboard and LogQL probe. Alert completion is recorded only when tested.",
    },
  );
  console.log(
    "Course live metrics, dashboard, LogQL" +
      (testAlert ? " and restored alert scenario" : "") +
      " passed.",
  );
} finally {
  for (const child of forwards) child.kill();
}
