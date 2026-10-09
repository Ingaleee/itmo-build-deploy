import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { requireDockerMemory } from "./resource-guard.mjs";
import { requireCourseRoot, redact, waitFor, sourceInfo } from "./common.mjs";
import { gatewayObjects } from "./gateway-dependency.mjs";
import { configureCourseProvider } from "./terraform-provider.mjs";
await requireCourseRoot();
const redactions = [];
const cluster = "itmo-build-deploy-course";
const namespace = cluster;
const context = "k3d-" + cluster;
const cache = path.resolve(".cache/course");
await mkdir(cache, { recursive: true });
const kubeconfig = path.join(cache, "kubeconfig.local");
const images = {
  api: process.env.COURSE_API_IMAGE || "",
  web: process.env.COURSE_WEB_IMAGE || "",
  postgres: process.env.COURSE_POSTGRES_IMAGE || "itmo-build-deploy-postgres:0.1.0",
};
for (const ref of Object.values(images))
  assert.match(ref, /itmo-build-deploy-/, "Set course image refs before deployment");
for (const component of ["api", "web"])
  assert.match(
    images[component],
    /@sha256:[a-f0-9]{64}$/,
    "Helm requires immutable image digests; use CI outputs or published Registry RepoDigests",
  );
const tools = {
  k3d: process.platform === "win32" ? ".cache/tools/k3d/k3d.exe" : "k3d",
  kubectl: process.platform === "win32" ? ".cache/tools/kubectl/kubectl.exe" : "kubectl",
  helm: process.platform === "win32" ? ".cache/tools/helm/windows-amd64/helm.exe" : "helm",
  terraform: process.platform === "win32" ? ".cache/tools/terraform/terraform.exe" : "terraform",
  openssl: process.platform === "win32" ? "C:/Program Files/Git/usr/bin/openssl.exe" : "openssl",
  curl: process.platform === "win32" ? "curl.exe" : "curl",
};
function run(program, args, input, allowFailure = false) {
  const result = spawnSync(tools[program] || program, args, {
    input,
    encoding: "utf8",
    timeout: 360000,
    maxBuffer: 2 ** 23,
  });
  if (result.error || (!allowFailure && result.status !== 0))
    throw Error(
      redact(
        program + " failed: " + (result.error?.message || result.stderr.slice(-1800)),
        redactions,
      ),
    );
  return result;
}
const kube = (args, input, allow = false) =>
  run(
    "kubectl",
    ["--kubeconfig", kubeconfig, "--context", context, "-n", namespace, ...args],
    input,
    allow,
  );
const apply = (object) => kube(["apply", "-f", "-"], JSON.stringify(object));
const revision = run("git", ["rev-parse", "HEAD"]).stdout.trim();
const clusterMemory = Number(process.env.COURSE_CLUSTER_MEMORY_MIB || 4096);
assert.ok(Number.isInteger(clusterMemory) && clusterMemory >= 3072 && clusterMemory <= 16384);
const existing = JSON.parse(run("k3d", ["cluster", "list", "-o", "json"]).stdout);
if (!existing.some((c) => c.name === cluster)) {
  requireDockerMemory(clusterMemory + 512);
  run("k3d", [
    "cluster",
    "create",
    cluster,
    "--image",
    "rancher/k3s:v1.35.5-k3s1",
    "--servers-memory",
    `${clusterMemory}m`,
    "--api-port",
    "127.0.0.1:3444",
    "--port",
    "127.0.0.1:3440:80@loadbalancer",
    "--port",
    "127.0.0.1:3443:443@loadbalancer",
    "--kubeconfig-update-default=false",
    "--kubeconfig-switch-context=false",
    "--wait",
    "--timeout",
    "180s",
  ]);
}
await writeFile(kubeconfig, run("k3d", ["kubeconfig", "get", cluster]).stdout, { mode: 0o600 });
// Pull published digests directly; Docker archive imports may lose Registry aliases.
for (const image of Object.values(images).filter((ref) => !ref.includes("@sha256:")))
  run("k3d", ["image", "import", image, "--cluster", cluster]);
const tf = ["-chdir=infra/terraform/namespace"];
await configureCourseProvider();
run("terraform", [...tf, "init", "-input=false"]);
const variables = [
  "-var=kube_context=" + context,
  "-var=kubeconfig_path=" + kubeconfig,
  "-var=namespace=" + namespace,
];
run("terraform", [...tf, "apply", "-auto-approve", ...variables]);
const imagePullSecrets = [];
if (process.env.COURSE_GHCR_TOKEN) {
  redactions.push(process.env.COURSE_GHCR_TOKEN);
  const auth = Buffer.from(
    `${process.env.COURSE_GHCR_USER || "Ingaleee"}:${process.env.COURSE_GHCR_TOKEN}`,
  ).toString("base64");
  redactions.push(auth);
  apply({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name: "course-ghcr" },
    type: "kubernetes.io/dockerconfigjson",
    stringData: { ".dockerconfigjson": JSON.stringify({ auths: { [process.env.COURSE_REGISTRY_HOST || "ghcr.io"]: { auth } } }) },
  });
  imagePullSecrets.push({ name: "course-ghcr" });
} else if (Object.values(images).some((ref) => ref.startsWith("ghcr.io/"))) {
  assert.equal(
    kube(["get", "secret", "course-ghcr", "-o", "name"], undefined, true).status,
    0,
    "Private GHCR images require a course-ghcr read-packages Secret or COURSE_GHCR_TOKEN",
  );
  imagePullSecrets.push({ name: "course-ghcr" });
}
const existingSecrets = kube(["get", "secret", "mesh-migration", "-o", "json"], undefined, true);
let migration, runtime;
if (existingSecrets.status === 0) {
  migration = Object.fromEntries(
    Object.entries(JSON.parse(existingSecrets.stdout).data).map(([key, value]) => [
      key,
      Buffer.from(value, "base64").toString(),
    ]),
  );
  runtime = Object.fromEntries(
    Object.entries(
      JSON.parse(kube(["get", "secret", "mesh-runtime", "-o", "json"]).stdout).data,
    ).map(([key, value]) => [key, Buffer.from(value, "base64").toString()]),
  );
} else {
  const secret = () => randomBytes(32).toString("hex");
  const owner = secret(),
    password = secret();
  runtime = {
    SECRET_KEY_BASE: secret(),
    MESH_GATEWAY_SECRET: secret(),
    MESH_WEBHOOK_SECRET: secret(),
    MESH_METRICS_TOKEN: secret(),
    DATABASE_URL: `postgres://mesh_runtime:${password}@db:5432/mesh_kubernetes`,
    QUEUE_DATABASE_URL: `postgres://mesh_runtime:${password}@db:5432/mesh_kubernetes_queue`,
  };
  migration = {
    ...runtime,
    DATABASE_URL: `postgres://mesh_owner:${owner}@db:5432/mesh_kubernetes`,
    QUEUE_DATABASE_URL: `postgres://mesh_owner:${owner}@db:5432/mesh_kubernetes_queue`,
  };
  apply({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name: "mesh-runtime" },
    stringData: runtime,
  });
  apply({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name: "mesh-migration" },
    stringData: migration,
  });
  apply({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name: "course-postgres" },
    stringData: { password: owner },
  });
}
for (const name of ["course-files", "course-database"])
  apply({
    apiVersion: "v1",
    kind: "PersistentVolumeClaim",
    metadata: { name },
    spec: { accessModes: ["ReadWriteOnce"], resources: { requests: { storage: "1Gi" } } },
  });
apply({
  apiVersion: "apps/v1",
  kind: "Deployment",
  metadata: { name: "db" },
  spec: {
    replicas: 1,
    strategy: { type: "Recreate" },
    selector: { matchLabels: { component: "db" } },
    template: {
      metadata: { labels: { component: "db", "mesh.showcase/dependency": "true" } },
      spec: {
        imagePullSecrets,
        automountServiceAccountToken: false,
        securityContext: {
          runAsNonRoot: true,
          runAsUser: 70,
          runAsGroup: 70,
          fsGroup: 70,
          seccompProfile: { type: "RuntimeDefault" },
        },
        containers: [
          {
            name: "db",
            image: images.postgres,
            imagePullPolicy: "IfNotPresent",
            securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: ["ALL"] } },
            env: [
              { name: "POSTGRES_USER", value: "mesh_owner" },
              { name: "POSTGRES_DB", value: "mesh_kubernetes" },
              {
                name: "POSTGRES_PASSWORD",
                valueFrom: { secretKeyRef: { name: "course-postgres", key: "password" } },
              },
            ],
            resources: {
              requests: { cpu: "50m", memory: "128Mi" },
              limits: { cpu: "1", memory: "384Mi" },
            },
            readinessProbe: {
              exec: { command: ["pg_isready", "-U", "mesh_owner", "-d", "mesh_kubernetes"] },
              periodSeconds: 3,
            },
            volumeMounts: [{ name: "database", mountPath: "/var/lib/postgresql" }],
          },
        ],
        volumes: [{ name: "database", persistentVolumeClaim: { claimName: "course-database" } }],
      },
    },
  },
});
apply({
  apiVersion: "v1",
  kind: "Service",
  metadata: { name: "db" },
  spec: { selector: { component: "db" }, ports: [{ port: 5432, targetPort: 5432 }] },
});
kube(["rollout", "status", "deployment/db", "--timeout=180s"]);
const psql = (db, sql) =>
  kube(
    [
      "exec",
      "-i",
      "deployment/db",
      "--",
      "psql",
      "-U",
      "mesh_owner",
      "-d",
      db,
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      "database=" + db,
    ],
    sql,
  ).stdout;
if (!runtime.GATEWAY_DATABASE_URL) {
  runtime.GATEWAY_DATABASE_URL = `postgres://mesh_gateway:${randomBytes(32).toString("hex")}@db:5432/mesh_kubernetes_gateway`;
  apply({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name: "mesh-runtime" },
    stringData: runtime,
  });
}
redactions.push(
  ...Object.values(runtime),
  ...Object.values(migration),
  ...["DATABASE_URL", "QUEUE_DATABASE_URL", "GATEWAY_DATABASE_URL"].map(
    (key) => new URL(runtime[key]).password,
  ),
);
if (
  !psql("mesh_kubernetes", "SELECT 1 FROM pg_roles WHERE rolname='mesh_gateway';").includes(
    "(1 row)",
  )
) {
  psql(
    "mesh_kubernetes",
    `CREATE ROLE mesh_gateway LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${new URL(runtime.GATEWAY_DATABASE_URL).password}';\n`,
  );
}
if (
  !psql(
    "mesh_kubernetes",
    "SELECT 1 FROM pg_database WHERE datname='mesh_kubernetes_gateway';",
  ).includes("(1 row)")
)
  psql("mesh_kubernetes", "CREATE DATABASE mesh_kubernetes_gateway OWNER mesh_gateway;\n");
psql("mesh_kubernetes_gateway", "GRANT CREATE, USAGE ON SCHEMA public TO mesh_gateway;\n");
for (const object of gatewayObjects(images.api, imagePullSecrets)) apply(object);
const roleExists = psql("mesh_kubernetes", "SELECT 1 FROM pg_roles WHERE rolname='mesh_runtime';");
if (!roleExists.includes("(1 row)")) {
  const password = new URL(runtime.DATABASE_URL).password;
  psql(
    "mesh_kubernetes",
    `CREATE ROLE mesh_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '${password}';\n`,
  );
}
const queueExists = psql(
  "mesh_kubernetes",
  "SELECT 1 FROM pg_database WHERE datname='mesh_kubernetes_queue';",
);
if (!queueExists.includes("(1 row)"))
  psql("mesh_kubernetes", "CREATE DATABASE mesh_kubernetes_queue OWNER mesh_owner;\n");
const args = [
  "--kube-context",
  context,
  "--kubeconfig",
  kubeconfig,
  "--namespace",
  namespace,
  "--set-string",
  "images.api=" + images.api,
  "--set-string",
  "images.web=" + images.web,
  "--set",
  "files.existingClaim=course-files",
  "--set",
  "scanFiles=false",
  "--set-string",
  "publicOrigin=https://itmo-build-deploy.localhost:3443",
];
// Small course guests have one vCPU. Keep production chart defaults unchanged.
for (const component of ["api", "web", "worker", "dispatcher"])
  args.push("--set-string", `${component}.resources.requests.cpu=50m`);
if (imagePullSecrets.length) args.push("--set", "imagePullSecrets[0].name=course-ghcr");
const migrationName = "mesh-migration-" + revision.slice(0, 8);
const preflight = run("helm", [
  "template",
  "mesh",
  "infra/helm/mesh",
  ...args,
  "--set",
  "migration.enabled=true",
  "--show-only",
  "templates/configmap.yaml",
  "--show-only",
  "templates/migration.yaml",
]).stdout.replaceAll("mesh-migration-1", migrationName);
kube(["apply", "-f", "-"], preflight);
kube(["wait", "--for=condition=complete", "job/" + migrationName, "--timeout=300s"]);
const grants = (await readFile("infra/kubernetes-lab/runtime-grants.sql", "utf8")).replaceAll(
  "mesh_showcase_kubernetes_runtime",
  "mesh_runtime",
);
for (const db of ["mesh_kubernetes", "mesh_kubernetes_queue"]) psql(db, grants);
kube([
  "annotate",
  "configmap/mesh-runtime",
  "meta.helm.sh/release-name=mesh",
  "meta.helm.sh/release-namespace=" + namespace,
  "--overwrite",
]);
kube(["label", "configmap/mesh-runtime", "app.kubernetes.io/managed-by=Helm", "--overwrite"]);
run("helm", [
  "upgrade",
  "--install",
  "mesh",
  "infra/helm/mesh",
  ...args,
  "--set",
  "networkPolicy.enabled=true",
  "--set",
  "networkPolicy.ingressNamespaceLabels.kubernetes\\.io/metadata\\.name=kube-system",
  "--wait",
  "--timeout",
  "300s",
]);
const tlsCert = path.join(cache, "kubernetes.crt"),
  tlsKey = path.join(cache, "kubernetes.key");
kube(["rollout", "status", "deployment/mesh-gateway", "--timeout=180s"]);
try {
  await readFile(tlsCert);
} catch {
  run("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:3072",
    "-nodes",
    "-sha256",
    "-days",
    "30",
    "-subj",
    "/CN=itmo-build-deploy.localhost",
    "-addext",
    "subjectAltName=DNS:itmo-build-deploy.localhost",
    "-keyout",
    tlsKey,
    "-out",
    tlsCert,
  ]);
}
apply({
  apiVersion: "v1",
  kind: "Secret",
  metadata: { name: "course-tls" },
  type: "kubernetes.io/tls",
  stringData: {
    "tls.crt": await readFile(tlsCert, "utf8"),
    "tls.key": await readFile(tlsKey, "utf8"),
  },
});
apply({
  apiVersion: "networking.k8s.io/v1",
  kind: "Ingress",
  // Traefik otherwise ranks PathPrefix(`/`) above short exact paths by rule length.
  metadata: { name: "course", annotations: { "traefik.ingress.kubernetes.io/router.priority": "100" } },
  spec: {
    ingressClassName: "traefik",
    tls: [{ hosts: ["itmo-build-deploy.localhost"], secretName: "course-tls" }],
    rules: [
      {
        host: "itmo-build-deploy.localhost",
        http: {
          paths: [
            ["/api", "Prefix", "mesh-api"],
            ["/ready", "Exact", "mesh-api"],
            ["/up", "Exact", "mesh-api"],
            ["/cable", "Prefix", "mesh-api"],
          ].map(([pathname, pathType, name]) => ({
            path: pathname,
            pathType,
            backend: { service: { name, port: { number: 3000 } } },
          })),
        },
      },
    ],
  },
});
apply({
  apiVersion: "networking.k8s.io/v1",
  kind: "Ingress",
  metadata: { name: "course-web", annotations: { "traefik.ingress.kubernetes.io/router.priority": "10" } },
  spec: {
    ingressClassName: "traefik",
    tls: [{ hosts: ["itmo-build-deploy.localhost"], secretName: "course-tls" }],
    rules: [{ host: "itmo-build-deploy.localhost", http: { paths: [{
      path: "/", pathType: "Prefix",
      backend: { service: { name: "mesh-web", port: { number: 3000 } } },
    }] } }],
  },
});
for (const route of ["/", "/ready", "/api/v1/session"]) {
  await waitFor(async () => {
    const status = run("curl", [
      "--silent",
      "--show-error",
      "--cacert",
      tlsCert,
      "--resolve",
      "itmo-build-deploy.localhost:3443:127.0.0.1",
      "--output",
      process.platform === "win32" ? "NUL" : "/dev/null",
      "--write-out",
      "%{http_code}",
      "--max-time",
      "15",
      "https://itmo-build-deploy.localhost:3443" + route,
    ]).stdout.trim();
    assert.equal(status, "200", route);
  }, "Kubernetes HTTPS " + route);
}
const pods = JSON.parse(kube(["get", "pods", "-o", "json"]).stdout).items;
await writeFile(
  "docs/course/evidence/kubernetes.json",
  JSON.stringify(
    {
      checked_at: new Date().toISOString(),
      ...sourceInfo(),
      environment: "Single-node k3d course cluster",
      namespace,
      images,
      pods: pods.map((p) => ({ name: p.metadata.name, phase: p.status.phase })),
      checks: [
        "Helm rollout",
        "ConfigMap/Secret refs",
        "migration job",
        "least-privilege SQL grants",
        "Ingress HTTPS 200 with pinned course certificate",
      ],
      scope:
        "Local Kubernetes acceptance; not high availability or an external production service.",
    },
    null,
    2,
  ) + "\n",
);
console.log("Course Kubernetes acceptance passed.");
