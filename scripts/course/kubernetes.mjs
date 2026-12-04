import { spawnSync } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { requireDockerMemory } from "./resource-guard.mjs";
import { requireCourseRoot, redact, waitFor, sourceInfo } from "./common.mjs";
import { gatewayObjects } from "./gateway-dependency.mjs";
import { configureCourseProvider } from "./terraform-provider.mjs";
import { clusterProfile, requireCluster, courseTool } from "./cluster-profile.mjs";
import { deployClusterEdge } from "./cluster-edge.mjs";
await requireCourseRoot();
const redactions = [];
let registryToken = process.env.COURSE_REGISTRY_TOKEN || process.env.COURSE_GHCR_TOKEN;
let registryUser = process.env.COURSE_REGISTRY_USER || process.env.COURSE_GHCR_USER || "Ingaleee";
if (process.env.COURSE_REGISTRY_CREDENTIALS_FILE) {
  assert.ok(
    process.env.COURSE_REGISTRY_HOST,
    "Specify the host for file-based Registry credentials",
  );
  const content = await readFile(process.env.COURSE_REGISTRY_CREDENTIALS_FILE, "utf8");
  let credentials;
  try {
    credentials = JSON.parse(content.replace(/^\uFEFF/, ""));
  } catch {
    throw Error("The Registry credential file is not valid JSON");
  }
  assert.deepEqual(
    credentials.scopes,
    ["read_registry"],
    "The cluster requires a read-only Registry token",
  );
  assert.ok(Date.parse(credentials.expires_at) > Date.now(), "The Registry pull token has expired");
  assert.ok(
    typeof credentials.token === "string" &&
      credentials.token.length > 0 &&
      typeof credentials.username === "string" &&
      credentials.username.length > 0,
    "Registry credentials are incomplete",
  );
  registryToken = credentials.token;
  registryUser = credentials.username;
}
const cluster = "itmo-build-deploy-course";
const namespace = cluster;
const profile = clusterProfile();
const { context, cache, kubeconfig } = profile;
await mkdir(cache, { recursive: true });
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
  k3d: courseTool("k3d"),
  kubectl: courseTool("kubectl"),
  helm: courseTool("helm"),
  terraform: courseTool("terraform"),
  openssl: process.platform === "win32" ? "C:/Program Files/Git/usr/bin/openssl.exe" : "openssl",
  curl: process.platform === "win32" ? "curl.exe" : "curl",
};
function run(program, args, input, allowFailure = false, options = {}) {
  const result = spawnSync(tools[program] || program, args, {
    input,
    encoding: "utf8",
    timeout: 360000,
    maxBuffer: 2 ** 23,
    ...options,
  });
  if (result.error || (!allowFailure && result.status !== 0)) {
    throw Error(
      redact(
        program + " failed: " + (result.error?.message || result.stderr.slice(-1800)),
        redactions,
      ),
    );
  }

  return result;
}
const workloadTimeout = (profile.timeout + 60) * 1000;
const kube = (args, input, allow = false) => {
  const timeout = ["wait", "rollout"].includes(args[0]) ? workloadTimeout : 360000;

  return run(
    "kubectl",
    ["--kubeconfig", kubeconfig, "--context", context, "-n", namespace, ...args],
    input,
    allow,
    { timeout },
  );
};
const apply = (object) => kube(["apply", "-f", "-"], JSON.stringify(object));
const revision = run("git", ["rev-parse", "HEAD"]).stdout.trim();
const clusterMemory = Number(process.env.COURSE_CLUSTER_MEMORY_MIB || 4096);
assert.ok(Number.isInteger(clusterMemory) && clusterMemory >= 3072 && clusterMemory <= 16384);
if (!profile.twoVM) {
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
}
const targetNodes = await requireCluster(profile);
if (profile.twoVM)
  for (const ref of Object.values(images))
    assert.match(
      ref,
      /@sha256:[a-f0-9]{64}$/,
      "The final cluster accepts published immutable images only",
    );
const tf = ["-chdir=infra/terraform/namespace"];
await configureCourseProvider();
run("terraform", [...tf, "init", "-input=false", "-lockfile=readonly"]);
run("terraform", [...tf, "test", "-no-color"]);
const variables = [
  "-var=kube_context=" + context,
  "-var=kubeconfig_path=" + kubeconfig,
  "-var=namespace=" + namespace,
];
run("terraform", [
  ...tf,
  "apply",
  "-auto-approve",
  ...(profile.twoVM ? ["-state=" + path.join(cache, "namespace.tfstate")] : []),
  ...variables,
]);
const registryPullSecretName = "course-registry-pull";
const imagePullSecrets = [];
if (registryToken) {
  redactions.push(registryToken);
  const auth = Buffer.from(`${registryUser}:${registryToken}`).toString("base64");
  redactions.push(auth);
  apply({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name: registryPullSecretName },
    type: "kubernetes.io/dockerconfigjson",
    stringData: {
      ".dockerconfigjson": JSON.stringify({
        auths: { [process.env.COURSE_REGISTRY_HOST || "ghcr.io"]: { auth } },
      }),
    },
  });
  imagePullSecrets.push({ name: registryPullSecretName });
} else if (
  Object.values(images).some(
    (ref) => ref.startsWith("ghcr.io/") || ref.startsWith("registry.gitlab.com/"),
  )
) {
  assert.equal(
    kube(["get", "secret", registryPullSecretName, "-o", "name"], undefined, true).status,
    0,
    "Private Registry images require a persistent read-only pull Secret or explicit registry credentials",
  );
  imagePullSecrets.push({ name: registryPullSecretName });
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
for (const name of ["course-files", "course-database"]) {
  const shared = profile.twoVM && name === "course-files";
  if (shared)
    apply({
      apiVersion: "v1",
      kind: "PersistentVolume",
      metadata: { name: "itmo-build-deploy-files-two-vm" },
      spec: {
        capacity: { storage: "1Gi" },
        accessModes: ["ReadWriteMany"],
        persistentVolumeReclaimPolicy: "Retain",
        storageClassName: "",
        mountOptions: ["nfsvers=4.1"],
        claimRef: { namespace, name },
        nfs: { server: "172.29.240.11", path: "/srv/itmo-build-deploy/files" },
      },
    });
  apply({
    apiVersion: "v1",
    kind: "PersistentVolumeClaim",
    metadata: { name },
    spec: {
      accessModes: [shared ? "ReadWriteMany" : "ReadWriteOnce"],
      resources: { requests: { storage: "1Gi" } },
      ...(shared ? { storageClassName: "", volumeName: "itmo-build-deploy-files-two-vm" } : {}),
    },
  });
}
apply({
  apiVersion: "apps/v1",
  kind: "Deployment",
  metadata: { name: "db" },
  spec: {
    replicas: 1,
    progressDeadlineSeconds: profile.timeout + 60,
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
              // The image's temporary init server accepts Unix sockets only.
              exec: {
                command: [
                  "pg_isready",
                  "-h",
                  "127.0.0.1",
                  "-U",
                  "mesh_owner",
                  "-d",
                  "mesh_kubernetes",
                ],
              },
              periodSeconds: profile.twoVM ? 10 : 3,
              timeoutSeconds: profile.twoVM ? 10 : 1,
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
kube(["rollout", "status", "deployment/db", `--timeout=${profile.timeout}s`]);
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
for (const object of gatewayObjects(images.api, imagePullSecrets)) {
  if (profile.twoVM && object.kind === "Deployment") {
    object.spec.progressDeadlineSeconds = profile.timeout + 60;
    const probe = object.spec.template.spec.containers[0].readinessProbe;
    probe.timeoutSeconds = 10;
    probe.periodSeconds = 10;
  }

  apply(object);
}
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
  "publicOrigin=" + profile.origin,
];
// Requests are an explicit development/TCG profile; production defaults stay in the chart.
for (const component of ["api", "web", "worker", "dispatcher"])
  args.push("--set-string", `${component}.resources.requests.cpu=50m`);
if (profile.twoVM)
  args.push(
    "--values",
    "infra/course/kubernetes-two-vm/values-compact.yaml",
    "--set",
    "topologySpread.enabled=true",
    "--set",
    "probes.startupPeriodSeconds=10",
    "--set",
    "probes.startupFailureThreshold=120",
    "--set",
    "probes.timeoutSeconds=10",
    "--set",
    "migration.timeoutSeconds=1200",
  );
if (imagePullSecrets.length) {
  args.push("--set-string", `imagePullSecrets[0].name=${registryPullSecretName}`);
}
const migrationName = `mesh-migration-${revision.slice(0, 8)}-${Date.now()}`;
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
kube(["wait", "--for=condition=complete", "job/" + migrationName, `--timeout=${profile.timeout}s`]);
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
run(
  "helm",
  [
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
    `${profile.timeout}s`,
  ],
  undefined,
  false,
  { timeout: workloadTimeout },
);
const tlsCert = profile.certificate,
  tlsKey = profile.key;
kube(["rollout", "status", "deployment/mesh-gateway", `--timeout=${profile.timeout}s`]);
try {
  const current = new X509Certificate(await readFile(tlsCert));
  assert.ok(
    Date.parse(current.validTo) > Date.now() + 7 * 86400000,
    "Renew the expiring course certificate",
  );
} catch {
  run("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:3072",
    "-nodes",
    "-sha256",
    "-days",
    "90",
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
if (profile.twoVM) {
  await deployClusterEdge(apply, profile.timeout);
  kube(["rollout", "status", "deployment/course-edge", `--timeout=${profile.timeout}s`]);
} else {
  apply({
    apiVersion: "networking.k8s.io/v1",
    kind: "Ingress",
    // Traefik otherwise ranks PathPrefix(`/`) above short exact paths by rule length.
    metadata: {
      name: "course",
      annotations: { "traefik.ingress.kubernetes.io/router.priority": "100" },
    },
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
    metadata: {
      name: "course-web",
      annotations: { "traefik.ingress.kubernetes.io/router.priority": "10" },
    },
    spec: {
      ingressClassName: "traefik",
      tls: [{ hosts: ["itmo-build-deploy.localhost"], secretName: "course-tls" }],
      rules: [
        {
          host: "itmo-build-deploy.localhost",
          http: {
            paths: [
              {
                path: "/",
                pathType: "Prefix",
                backend: { service: { name: "mesh-web", port: { number: 3000 } } },
              },
            ],
          },
        },
      ],
    },
  });
}
for (const route of ["/", "/ready", "/api/v1/session"]) {
  await waitFor(async () => {
    const status = run("curl", [
      "--silent",
      "--show-error",
      "--cacert",
      tlsCert,
      "--resolve",
      "itmo-build-deploy.localhost:3443:" + profile.address,
      "--output",
      process.platform === "win32" ? "NUL" : "/dev/null",
      "--write-out",
      "%{http_code}",
      "--max-time",
      profile.twoVM ? "120" : "15",
      profile.origin + route,
    ]).stdout.trim();
    assert.equal(status, "200", route);
  }, "Kubernetes HTTPS " + route);
}
const pods = JSON.parse(kube(["get", "pods", "-o", "json"]).stdout).items;
await writeFile(
  `docs/course/evidence/${profile.twoVM ? "kubernetes-two-vm-deployment" : "kubernetes"}.json`,
  JSON.stringify(
    {
      checked_at: new Date().toISOString(),
      ...sourceInfo(),
      environment: profile.description,
      context,
      nodes: targetNodes.map((n) => ({
        name: n.metadata.name,
        machine_id: n.status.nodeInfo.machineID,
      })),
      namespace,
      images,
      pods: pods.map((p) => ({ name: p.metadata.name, phase: p.status.phase })),
      checks: [
        "Helm rollout",
        "ConfigMap/Secret refs",
        "migration job",
        "least-privilege SQL grants",
        "HTTPS routing 200 with pinned course certificate",
      ],
      scope:
        "Local Kubernetes acceptance; not high availability or an external production service.",
    },
    null,
    2,
  ) + "\n",
);
console.log("Course Kubernetes acceptance passed.");
