import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";
import path from "node:path";
import { parseAllDocuments } from "yaml";
import { clusterProfile, requireCluster, courseTool } from "./cluster-profile.mjs";
import { clusterMetricObjects, nodeDiscovery } from "./cluster-metrics.mjs";
import { requireCourseRoot, sourceInfo } from "./common.mjs";
await requireCourseRoot();
const profile = clusterProfile();
const observedNodes = await requireCluster(profile);
const { namespace, kubeconfig } = profile;
const program = courseTool("kubectl");
function kube(args, input, target = namespace) {
  if (![namespace, "itmo-build-deploy-metrics"].includes(target))
    throw Error("Unexpected observability namespace");
  const result = spawnSync(
    program,
    ["--kubeconfig", kubeconfig, "--context", profile.context, "-n", target, ...args],
    { input, encoding: "utf8", timeout: (profile.timeout + 60) * 1000, maxBuffer: 2 ** 22 },
  );
  if (result.error || result.status !== 0) throw result.error || Error(result.stderr.slice(-1200));
  return result.stdout;
}
const apply = (object) => kube(["apply", "-f", "-"], JSON.stringify(object));
const config = (name, data) =>
  apply({ apiVersion: "v1", kind: "ConfigMap", metadata: { name }, data });
const exporterObjects = parseAllDocuments(
  await readFile("infra/course/node-exporter.yaml", "utf8"),
).map((d) => d.toJS());
for (const object of exporterObjects) {
  if (profile.twoVM && object.kind === "DaemonSet") {
    const pod = object.spec.template.spec;
    pod.containers[0].args[0] = "--path.procfs=/host/proc";
    pod.containers[0].readinessProbe.timeoutSeconds = 10;
    pod.containers[0].resources.limits.cpu = "500m";
    pod.containers[0].volumeMounts.push({ name: "proc", mountPath: "/host/proc", readOnly: true });
    pod.volumes.push({ name: "proc", hostPath: { path: "/proc", type: "Directory" } });
  }
  kube(["apply", "-f", "-"], JSON.stringify(object), "itmo-build-deploy-metrics");
}
for (const object of clusterMetricObjects(namespace))
  kube(["apply", "-f", "-"], JSON.stringify(object), object.metadata.namespace || namespace);

kube(
  ["rollout", "status", "daemonset/course-node-exporter", `--timeout=${profile.timeout}s`],
  undefined,
  "itmo-build-deploy-metrics",
);
const secret = JSON.parse(kube(["get", "secret", "mesh-runtime", "-o", "json"]));
const token = Buffer.from(secret.data.MESH_METRICS_TOKEN, "base64").toString();
const prometheus = `global:
  scrape_interval: 5s
  evaluation_interval: 5s
rule_files: [/etc/course/alerts.yml]
alerting:
  alertmanagers:
    - static_configs:
        - targets: ['course-alertmanager:9093']
scrape_configs:
  - job_name: course-api
    metrics_path: /internal/metrics
    authorization:
      type: Bearer
      credentials: ${token}
    static_configs:
      - targets: ['mesh-api:3000']
  - job_name: prometheus
    static_configs:
      - targets: ['localhost:9090']
  - job_name: course-node
${nodeDiscovery}
  - job_name: course-cluster
    static_configs:
      - targets: ['itmo-build-deploy-state.itmo-build-deploy-metrics.svc:8080']
`;
apply({
  apiVersion: "v1",
  kind: "Secret",
  metadata: { name: "course-prometheus-config" },
  stringData: { "prometheus.yml": prometheus },
});
config("course-alerts", {
  "alerts.yml": await readFile("infra/course/observability/alerts.yml", "utf8"),
});
config("course-alertmanager", {
  "alertmanager.yml": await readFile("infra/course/observability/alertmanager.yml", "utf8"),
});
config("course-loki", {
  "loki.yml": (await readFile("infra/course/observability/loki.yml", "utf8")).replaceAll(
    "/loki",
    "/course-data/loki",
  ),
});
config("course-grafana", {
  "datasources.yaml": (await readFile("infra/course/observability/datasources.yaml", "utf8"))
    .replaceAll("http://prometheus:", "http://course-prometheus:")
    .replaceAll("http://loki:", "http://course-loki:"),
});
config("course-dashboard-provider", {
  "provider.yaml": await readFile("infra/course/observability/provider.yaml", "utf8"),
});
const dashboard = JSON.parse(await readFile("infra/course/observability/dashboard.json", "utf8"));
for (const [id, title, expr, x] of [
  [5, "Node available RAM", "node_memory_MemAvailable_bytes", 0],
  [
    6,
    "Node CPU busy fraction",
    '1 - avg by(node) (rate(node_cpu_seconds_total{mode="idle"}[2m]))',
    12,
  ],
  [
    7,
    "Node root disk used fraction",
    '1 - node_filesystem_avail_bytes{mountpoint="/",fstype!~"tmpfs|overlay"} / node_filesystem_size_bytes{mountpoint="/",fstype!~"tmpfs|overlay"}',
    0,
  ],
  [8, "Kubernetes Ready nodes", 'kube_node_status_condition{condition="Ready",status="true"}', 12],
  [
    9,
    "Available application replicas",
    'kube_deployment_status_replicas_available{namespace="itmo-build-deploy-course"}',
    0,
  ],
]) {
  dashboard.panels.push({
    id,
    title,
    type: "timeseries",
    gridPos: { x, y: 16 + Math.floor((id - 5) / 2) * 6, w: 12, h: 6 },
    datasource: { type: "prometheus", uid: "course-prometheus" },
    targets: [{ refId: "A", expr }],
  });
}
config("course-dashboard", { "dashboard.json": JSON.stringify(dashboard) });
// Preserve the password on re-deploy; never publish it to evidence.
const existing = spawnSync(
  program,
  [
    "--kubeconfig",
    kubeconfig,
    "--context",
    profile.context,
    "-n",
    namespace,
    "get",
    "secret",
    "course-grafana",
    "-o",
    "name",
  ],
  { encoding: "utf8" },
);
if (existing.status !== 0)
  apply({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name: "course-grafana" },
    stringData: { password: randomBytes(32).toString("hex") },
  });
apply({
  apiVersion: "v1",
  kind: "PersistentVolumeClaim",
  metadata: { name: "course-observability" },
  spec: { accessModes: ["ReadWriteOnce"], resources: { requests: { storage: "2Gi" } } },
});
const components = [
  {
    name: "prometheus",
    image: "prom/prometheus:v3.15.0",
    port: 9090,
    memory: 256,
    args: [
      "--config.file=/etc/prometheus/prometheus.yml",
      "--storage.tsdb.path=/course-data/prometheus",
      "--storage.tsdb.retention.time=7d",
      "--storage.tsdb.retention.size=256MB",
    ],
    configs: [
      ["course-prometheus-config", "secret", "/etc/prometheus"],
      ["course-alerts", "configMap", "/etc/course"],
    ],
    ready: "/-/ready",
  },
  {
    name: "loki",
    image: "grafana/loki:3.7.8",
    port: 3100,
    memory: 384,
    args: ["-config.file=/etc/course/loki.yml"],
    configs: [["course-loki", "configMap", "/etc/course"]],
    ready: "/ready",
  },
  {
    name: "alertmanager",
    image: "prom/alertmanager:v0.34.1",
    port: 9093,
    memory: 128,
    args: [
      "--config.file=/etc/course/alertmanager.yml",
      "--storage.path=/course-data/alertmanager",
    ],
    configs: [["course-alertmanager", "configMap", "/etc/course"]],
    ready: "/-/ready",
  },
  {
    name: "grafana",
    image: "grafana/grafana:13.2.3",
    port: 3000,
    memory: profile.twoVM ? 384 : 512,
    configs: [
      ["course-grafana", "configMap", "/etc/grafana/provisioning/datasources"],
      ["course-dashboard-provider", "configMap", "/etc/grafana/provisioning/dashboards"],
      ["course-dashboard", "configMap", "/var/lib/grafana/dashboards"],
    ],
    ready: "/api/health",
    env: [
      {
        name: "GF_SECURITY_ADMIN_PASSWORD",
        valueFrom: { secretKeyRef: { name: "course-grafana", key: "password" } },
      },
      ...Object.entries({
        GF_PATHS_DATA: "/course-data/grafana",
        GF_PATHS_PLUGINS: "/tmp/plugins",
        GF_AUTH_ANONYMOUS_ENABLED: "false",
        GF_USERS_ALLOW_SIGN_UP: "false",
        GF_ANALYTICS_REPORTING_ENABLED: "false",
        GF_PLUGINS_PREINSTALL_DISABLED: "true",
      }).map(([name, value]) => ({ name, value })),
    ],
  },
];
// API discovery uses the service CA and projected service-account token.
// Permit the Service address and its DNAT destination, not arbitrary egress.
apply({
  apiVersion: "networking.k8s.io/v1",
  kind: "NetworkPolicy",
  metadata: { name: "course-prometheus-discovery" },
  spec: {
    podSelector: { matchLabels: { app: "mesh", component: "course-prometheus" } },
    policyTypes: ["Egress"],
    egress: [
      {
        to: [
          { ipBlock: { cidr: "10.43.0.1/32" } },
          ...observedNodes.flatMap((n) =>
            n.status.addresses
              .filter((a) => a.type === "InternalIP")
              .map((a) => ({ ipBlock: { cidr: a.address + "/32" } })),
          ),
        ],
        ports: [
          { protocol: "TCP", port: 443 },
          { protocol: "TCP", port: 6443 },
        ],
      },
    ],
  },
});
// Add only the necessary observability ports between same-namespace app pods.
apply({
  apiVersion: "networking.k8s.io/v1",
  kind: "NetworkPolicy",
  metadata: { name: "course-observability" },
  spec: {
    podSelector: { matchLabels: { app: "mesh" } },
    policyTypes: ["Ingress", "Egress"],
    ingress: [
      {
        from: [{ podSelector: { matchLabels: { app: "mesh" } } }],
        ports: [9090, 9093, 3100, 3000].map((port) => ({ protocol: "TCP", port })),
      },
    ],
    egress: [
      {
        to: [{ podSelector: { matchLabels: { app: "mesh" } } }],
        ports: [9090, 9093, 3100, 3000].map((port) => ({ protocol: "TCP", port })),
      },
    ],
  },
});
kube(
  ["apply", "-f", "-"],
  JSON.stringify({
    apiVersion: "networking.k8s.io/v1",
    kind: "NetworkPolicy",
    metadata: { name: "course-node-metrics" },
    spec: {
      podSelector: { matchLabels: { app: "mesh", component: "course-prometheus" } },
      policyTypes: ["Egress"],
      egress: [
        {
          to: [
            {
              namespaceSelector: {
                matchLabels: { "kubernetes.io/metadata.name": "itmo-build-deploy-metrics" },
              },
            },
          ],
          ports: [9100, 8080].map((port) => ({ protocol: "TCP", port })),
        },
      ],
    },
  }),
);
for (const component of components) {
  const name = "course-" + component.name;
  // app=mesh permits metrics traffic through the existing application policy.
  const labels = { app: "mesh", component: name };
  const configurationHash = createHash("sha256")
    .update(
      component.configs
        .map(([name, type]) => kube(["get", type.toLowerCase(), name, "-o", "json"]))
        .join("\n"),
    )
    .digest("hex");
  const volumes = [
    { name: "data", persistentVolumeClaim: { claimName: "course-observability" } },
    { name: "tmp", emptyDir: { sizeLimit: "128Mi" } },
  ];
  const mounts = [
    { name: "data", mountPath: "/course-data" },
    { name: "tmp", mountPath: "/tmp" },
  ];
  for (const [configName, type, mountPath] of component.configs) {
    volumes.push({
      name: configName,
      [type]: type === "secret" ? { secretName: configName } : { name: configName },
    });
    mounts.push({ name: configName, mountPath, readOnly: true });
  }
  apply({
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: { name },
    spec: {
      replicas: 1,
      progressDeadlineSeconds: profile.timeout + 60,
      strategy: { type: "Recreate" },
      selector: { matchLabels: labels },
      template: {
        metadata: { labels, annotations: { "course/configuration-sha256": configurationHash } },
        spec: {
          serviceAccountName: component.name === "prometheus" ? "course-prometheus" : "default",
          automountServiceAccountToken: component.name === "prometheus",
          securityContext: {
            runAsNonRoot: true,
            runAsUser: 10001,
            runAsGroup: 10001,
            fsGroup: 10001,
            seccompProfile: { type: "RuntimeDefault" },
          },
          containers: [
            {
              name: component.name,
              image: component.image,
              args: component.args,
              env: component.env,
              ports: [{ name: "http", containerPort: component.port }],
              securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: ["ALL"] } },
              resources: {
                requests: {
                  cpu: "25m",
                  memory: profile.twoVM
                    ? component.name === "alertmanager"
                      ? "32Mi"
                      : "64Mi"
                    : "128Mi",
                },
                limits: { cpu: "1", memory: component.memory + "Mi" },
              },
              readinessProbe: {
                httpGet: { path: component.ready, port: "http" },
                initialDelaySeconds: 10,
                periodSeconds: 15,
                timeoutSeconds: 10,
              },
              volumeMounts: mounts,
            },
          ],
          volumes,
        },
      },
    },
  });
  apply({
    apiVersion: "v1",
    kind: "Service",
    metadata: { name },
    spec: { selector: labels, ports: [{ name: "http", port: component.port, targetPort: "http" }] },
  });

  kube([
    "rollout",
    "status",
    "deployment/course-" + component.name,
    `--timeout=${profile.timeout}s`,
  ]);
  const deployment = JSON.parse(kube(["get", "deployment/course-" + component.name, "-o", "json"]));
  assert.equal(deployment.spec.replicas, 1, "Monitoring must not be scaled down during acceptance");
  assert.equal(deployment.status.availableReplicas, 1, "The monitoring replica must be available");
}

await writeFile(
  `docs/course/evidence/${profile.twoVM ? "kubernetes-two-vm-observability" : "kubernetes-observability"}.json`,
  JSON.stringify(
    {
      checked_at: new Date().toISOString(),
      ...sourceInfo(),
      namespace,
      services: components.map((c) => ({ name: "course-" + c.name, image: c.image, port: c.port })),
      scope:
        "Deployments became ready; verify live scrape, log delivery, queries and alerts separately.",
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Course observability workloads are ready; perform the scrape/log/alert checks in the runbook.",
);
