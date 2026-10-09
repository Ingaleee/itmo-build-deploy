import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";
import path from "node:path";
import { requireCourseRoot, sourceInfo } from "./common.mjs";
await requireCourseRoot();
const namespace = "itmo-build-deploy-course";
const kubeconfig = path.resolve(".cache/course/kubeconfig.local");
const program = process.platform === "win32" ? ".cache/tools/kubectl/kubectl.exe" : "kubectl";
function kube(args, input, target = namespace) {
  if (![namespace, "itmo-build-deploy-metrics"].includes(target))
    throw Error("Unexpected observability namespace");
  const result = spawnSync(
    program,
    ["--kubeconfig", kubeconfig, "--context", "k3d-" + namespace, "-n", target, ...args],
    { input, encoding: "utf8", timeout: 300000, maxBuffer: 2 ** 22 },
  );
  if (result.error || result.status !== 0) throw result.error || Error(result.stderr.slice(-1200));
  return result.stdout;
}
const apply = (object) => kube(["apply", "-f", "-"], JSON.stringify(object));
const config = (name, data) =>
  apply({ apiVersion: "v1", kind: "ConfigMap", metadata: { name }, data });
kube(["apply", "-f", "infra/course/node-exporter.yaml"], undefined, "itmo-build-deploy-metrics");
kube(
  ["rollout", "status", "daemonset/course-node-exporter", "--timeout=240s"],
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
    static_configs:
      - targets: ['course-node-exporter.itmo-build-deploy-metrics.svc:9100']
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
  [6, "Node CPU busy fraction", '1 - avg(rate(node_cpu_seconds_total{mode="idle"}[2m]))', 12],
]) {
  dashboard.panels.push({
    id,
    title,
    type: "timeseries",
    gridPos: { x, y: 14, w: 12, h: 6 },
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
    "k3d-" + namespace,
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
    memory: 512,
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
for (const component of components) {
  const name = "course-" + component.name;
  // app=mesh permits metrics traffic through the existing application policy.
  const labels = { app: "mesh", component: name };
  const configurationHash = createHash("sha256")
    .update(component.configs.map(([name, type]) => kube(["get", type.toLowerCase(), name, "-o", "json"])).join("\n"))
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
      strategy: { type: "Recreate" },
      selector: { matchLabels: labels },
      template: {
        metadata: { labels, annotations: { "course/configuration-sha256": configurationHash } },
        spec: {
          automountServiceAccountToken: false,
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
                requests: { cpu: "25m", memory: "128Mi" },
                limits: { cpu: "1", memory: component.memory + "Mi" },
              },
              readinessProbe: {
                httpGet: { path: component.ready, port: "http" },
                initialDelaySeconds: 10,
                periodSeconds: 5,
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
}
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
for (const component of components)
  kube(["rollout", "status", "deployment/course-" + component.name, "--timeout=240s"]);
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
              podSelector: { matchLabels: { app: "course-node-exporter" } },
            },
          ],
          ports: [{ protocol: "TCP", port: 9100 }],
        },
      ],
    },
  }),
);
await writeFile(
  "docs/course/evidence/kubernetes-observability.json",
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
