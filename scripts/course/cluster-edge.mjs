import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export async function deployClusterEdge(apply, timeoutSeconds = 1200) {
  const lock = JSON.parse(await readFile("infra/course/kubernetes-oct22/images.lock.json", "utf8"));
  const config = `pid /tmp/nginx.pid;
error_log /dev/stderr;
events { worker_connections 256; }
http {
  access_log /dev/stdout; error_log /dev/stderr;
  client_body_temp_path /tmp/body; proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  map $http_upgrade $connection_upgrade { default upgrade; '' close; }
  server {
    listen 8443 ssl;
    ssl_certificate /tls/tls.crt; ssl_certificate_key /tls/tls.key;
    client_max_body_size 25m;
    # Keep the complete header set here so every location inherits it together.
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Port 3443;
    proxy_set_header X-Request-Id $request_id;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_http_version 1.1;
    proxy_read_timeout 120s;
    location ~ ^/(api(?:/|$)|ready$|up$|cable(?:/|$)) {
      proxy_pass http://mesh-api:3000;
    }
    location / { proxy_pass http://mesh-web:3000; }
  }
}
`;
  apply({
    apiVersion: "v1",
    kind: "ConfigMap",
    metadata: { name: "course-edge" },
    data: { "nginx.conf": config },
  });
  const labels = { app: "mesh", component: "edge" };
  apply({
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: { name: "course-edge" },
    spec: {
      replicas: 1,
      progressDeadlineSeconds: timeoutSeconds + 60,
      selector: { matchLabels: labels },
      template: {
        metadata: {
          labels,
          annotations: {
            "course/configuration-sha256": createHash("sha256").update(config).digest("hex"),
          },
        },
        spec: {
          automountServiceAccountToken: false,
          securityContext: {
            runAsNonRoot: true,
            runAsUser: 101,
            runAsGroup: 101,
            seccompProfile: { type: "RuntimeDefault" },
          },
          containers: [
            {
              name: "edge",
              image: lock.images.nginx,
              command: ["nginx", "-c", "/etc/course/nginx.conf", "-g", "daemon off;"],
              ports: [{ name: "https", containerPort: 8443 }],
              resources: {
                requests: { cpu: "25m", memory: "32Mi" },
                limits: { cpu: "1", memory: "96Mi" },
              },
              securityContext: {
                readOnlyRootFilesystem: true,
                allowPrivilegeEscalation: false,
                capabilities: { drop: ["ALL"] },
              },
              readinessProbe: { tcpSocket: { port: "https" }, timeoutSeconds: 10 },
              volumeMounts: [
                { name: "config", mountPath: "/etc/course", readOnly: true },
                { name: "tls", mountPath: "/tls", readOnly: true },
                { name: "tmp", mountPath: "/tmp" },
              ],
            },
          ],
          volumes: [
            { name: "config", configMap: { name: "course-edge" } },
            { name: "tls", secret: { secretName: "course-tls" } },
            { name: "tmp", emptyDir: { sizeLimit: "64Mi" } },
          ],
        },
      },
    },
  });
  apply({
    apiVersion: "v1",
    kind: "Service",
    metadata: { name: "course-edge" },
    spec: {
      type: "NodePort",
      selector: labels,
      ports: [{ name: "https", port: 443, targetPort: "https", nodePort: 30443 }],
    },
  });
  apply({
    apiVersion: "networking.k8s.io/v1",
    kind: "NetworkPolicy",
    metadata: { name: "course-edge" },
    spec: {
      podSelector: { matchLabels: labels },
      policyTypes: ["Ingress"],
      ingress: [{ ports: [{ protocol: "TCP", port: 8443 }] }],
    },
  });
}
