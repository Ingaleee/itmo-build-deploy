import assert from "node:assert/strict";

export function requireNodeSamples(rows, names, description) {
  for (const name of names) {
    const selected = rows.filter((row) => row.metric.node === name);
    assert.ok(selected.length, `${description}: missing node ${name}`);
    assert.ok(
      selected.every((row) => Number.isFinite(Number(row.value[1]))),
      `${description}: non-finite sample for ${name}`,
    );
  }
}

export function clusterMetricObjects(namespace) {
  const metrics = "itmo-build-deploy-metrics";
  const sa = (name, ns) => ({
    apiVersion: "v1",
    kind: "ServiceAccount",
    metadata: { name, namespace: ns },
  });
  const role = (kind, name, ns, rules) => ({
    apiVersion: "rbac.authorization.k8s.io/v1",
    kind,
    metadata: { name, ...(ns ? { namespace: ns } : {}) },
    rules,
  });
  const binding = (kind, name, ns, roleKind, roleName, subject, subjectNS) => ({
    apiVersion: "rbac.authorization.k8s.io/v1",
    kind,
    metadata: { name, ...(ns ? { namespace: ns } : {}) },
    roleRef: { apiGroup: "rbac.authorization.k8s.io", kind: roleKind, name: roleName },
    subjects: [{ kind: "ServiceAccount", name: subject, namespace: subjectNS }],
  });
  const name = "itmo-build-deploy-state";
  const labels = { app: name };
  return [
    sa("course-prometheus", namespace),
    role("Role", "course-metric-discovery", metrics, [
      { apiGroups: [""], resources: ["pods"], verbs: ["get", "list", "watch"] },
    ]),
    binding(
      "RoleBinding",
      "course-metric-discovery",
      metrics,
      "Role",
      "course-metric-discovery",
      "course-prometheus",
      namespace,
    ),
    sa(name, metrics),
    role("ClusterRole", name, null, [
      { apiGroups: [""], resources: ["nodes"], verbs: ["list", "watch"] },
    ]),
    binding("ClusterRoleBinding", name, null, "ClusterRole", name, name, metrics),
    role("Role", name, namespace, [
      { apiGroups: [""], resources: ["pods"], verbs: ["list", "watch"] },
      { apiGroups: ["apps"], resources: ["deployments"], verbs: ["list", "watch"] },
    ]),
    binding("RoleBinding", name, namespace, "Role", name, name, metrics),
    {
      apiVersion: "apps/v1",
      kind: "Deployment",
      metadata: { name, namespace: metrics },
      spec: {
        replicas: 1,
        selector: { matchLabels: labels },
        template: {
          metadata: { labels },
          spec: {
            serviceAccountName: name,
            automountServiceAccountToken: true,
            securityContext: {
              runAsNonRoot: true,
              runAsUser: 65534,
              seccompProfile: { type: "RuntimeDefault" },
            },
            containers: [
              {
                name: "metrics",
                image: "registry.k8s.io/kube-state-metrics/kube-state-metrics:v2.20.0",
                args: ["--resources=nodes,pods,deployments", `--namespaces=${namespace}`],
                ports: [
                  { name: "metrics", containerPort: 8080 },
                  { name: "telemetry", containerPort: 8081 },
                ],
                readinessProbe: {
                  httpGet: { path: "/readyz", port: "telemetry" },
                  timeoutSeconds: 10,
                },
                resources: {
                  requests: { cpu: "25m", memory: "32Mi" },
                  limits: { cpu: "1", memory: "128Mi" },
                },
                securityContext: {
                  readOnlyRootFilesystem: true,
                  allowPrivilegeEscalation: false,
                  capabilities: { drop: ["ALL"] },
                },
              },
            ],
          },
        },
      },
    },
    {
      apiVersion: "v1",
      kind: "Service",
      metadata: { name, namespace: metrics },
      spec: { selector: labels, ports: [{ name: "metrics", port: 8080, targetPort: "metrics" }] },
    },
  ];
}

export const nodeDiscovery = `
    kubernetes_sd_configs:
      - role: pod
        namespaces: { names: [itmo-build-deploy-metrics] }
    relabel_configs:
      - source_labels: [__meta_kubernetes_pod_label_app]
        regex: course-node-exporter
        action: keep
      - source_labels: [__meta_kubernetes_pod_ready]
        regex: 'true'
        action: keep
      - source_labels: [__meta_kubernetes_pod_node_name]
        target_label: node
`;
