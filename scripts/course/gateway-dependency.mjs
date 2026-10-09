export function gatewayObjects(apiImage, imagePullSecrets) {
  const labels = { app: "mesh", component: "gateway", "mesh.showcase/dependency": "true" };
  return [
    {
      apiVersion: "apps/v1",
      kind: "Deployment",
      metadata: { name: "mesh-gateway" },
      spec: {
        replicas: 1,
        selector: { matchLabels: { app: "mesh", component: "gateway" } },
        template: {
          metadata: { labels },
          spec: {
            imagePullSecrets,
            automountServiceAccountToken: false,
            securityContext: {
              runAsNonRoot: true,
              runAsUser: 10001,
              runAsGroup: 10001,
              seccompProfile: { type: "RuntimeDefault" },
            },
            containers: [
              {
                name: "gateway",
                image: apiImage,
                command: [
                  "bundle",
                  "exec",
                  "puma",
                  "-b",
                  "tcp://0.0.0.0:3102",
                  "gateway/config.ru",
                ],
                envFrom: [{ secretRef: { name: "mesh-runtime" } }],
                ports: [{ name: "http", containerPort: 3102 }],
                readinessProbe: { httpGet: { path: "/health", port: "http" }, periodSeconds: 3 },
                resources: {
                  requests: { cpu: "100m", memory: "128Mi" },
                  limits: { cpu: "1", memory: "256Mi" },
                },
                securityContext: {
                  readOnlyRootFilesystem: true,
                  allowPrivilegeEscalation: false,
                  capabilities: { drop: ["ALL"] },
                },
                volumeMounts: [{ name: "tmp", mountPath: "/tmp" }],
              },
            ],
            volumes: [{ name: "tmp", emptyDir: { sizeLimit: "64Mi" } }],
          },
        },
      },
    },
    {
      apiVersion: "v1",
      kind: "Service",
      metadata: { name: "gateway" },
      spec: {
        selector: { app: "mesh", component: "gateway" },
        ports: [{ port: 3102, targetPort: "http" }],
      },
    },
    {
      apiVersion: "networking.k8s.io/v1",
      kind: "NetworkPolicy",
      metadata: { name: "course-gateway" },
      spec: {
        podSelector: { matchLabels: { app: "mesh", component: "gateway" } },
        policyTypes: ["Ingress"],
        ingress: [
          {
            from: [{ podSelector: { matchLabels: { app: "mesh" } } }],
            ports: [{ protocol: "TCP", port: 3102 }],
          },
        ],
      },
    },
  ];
}
