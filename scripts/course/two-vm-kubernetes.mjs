import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { parse, stringify } from "yaml";
import { evidence, requireCourseRoot, run, waitFor } from "./common.mjs";
import { guest, toGuest } from "./vm-access.mjs";
import { twoVMNodes, waitForTwoVMNodes } from "./two-vm-acceptance.mjs";
import { isCourseLauncher } from "./terraform-two-vm.mjs";

await requireCourseRoot();
const action = process.argv[2];
assert.ok(["prepare", "install", "verify"].includes(action), "Use prepare, install or verify");
const configDirectory = "infra/course/kubernetes-two-vm";
const cache = path.resolve(".cache/course/kubernetes-two-vm");
const downloads = path.join(cache, "downloads");
const lock = JSON.parse(await readFile(`${configDirectory}/artifacts.lock.json`, "utf8"));
const namespace = "itmo-build-deploy-two-vm";
const context = namespace;
const kubeconfig = path.join(cache, "kubeconfig.local");
const destination = "/home/student/itmo-build-deploy-k3s";
const secrets = [];
const digest = async (file) => {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
};
assert.equal(lock.version, "v1.35.5+k3s1");
assert.equal(lock.architecture, "linux/amd64");
assert.match(lock.probe_image, /^docker\.io\/library\/busybox:1\.37\.0@sha256:[a-f0-9]{64}$/);
assert.deepEqual(lock.assets.map((a) => a.name).sort(), [
  "install.sh",
  "k3s",
  "k3s-airgap-images-amd64.tar.zst",
]);

async function verifyArtifact(asset) {
  const file = path.join(downloads, asset.name);
  assert.match(asset.sha256, /^[a-f0-9]{64}$/);
  assert.equal((await stat(file)).size, asset.bytes, `${asset.name} size differs`);
  assert.equal(await digest(file), asset.sha256, `${asset.name} checksum differs`);
  return file;
}

if (action === "prepare") {
  await mkdir(downloads, { recursive: true });
  for (const asset of lock.assets) {
    try {
      await verifyArtifact(asset);
    } catch {
      const url = new URL(asset.url);
      assert.equal(url.protocol, "https:");
      assert.ok(["github.com", "raw.githubusercontent.com"].includes(url.hostname));
      console.log(`Downloading ${asset.name} (${asset.bytes} bytes)`);
      const response = await fetch(url, { signal: AbortSignal.timeout(600000) });
      assert.ok(response.ok, `Download failed: ${response.status}`);
      assert.equal(new URL(response.url).protocol, "https:");
      const partial = path.join(downloads, asset.name + ".partial");
      await pipeline(Readable.fromWeb(response.body), createWriteStream(partial, { mode: 0o600 }));
      assert.equal((await stat(partial)).size, asset.bytes);
      assert.equal(await digest(partial), asset.sha256, "Refusing an unverified download");
      await rename(partial, path.join(downloads, asset.name));
      await verifyArtifact(asset);
    }
    console.log(`SHA256 verified: ${asset.name}`);
  }
  await evidence("kubernetes-two-vm-preparation", {
    assignment_date: "2026-10-15",
    version: lock.version,
    artifacts: lock.assets.map(({ name, sha256, bytes }) => ({ name, sha256, bytes })),
    downloads_verified: true,
    vm_started: false,
    kubernetes_installed: false,
    runtime_verified: false,
    scope:
      "Files and official download checksums only. No SSH, VM, container or cluster was started or checked.",
  });
  console.log(
    "Prepared files only. To install later: two-vm-kubernetes.ps1 -Action Start, then -Action Install.",
  );
  process.exit(0);
}

// Do not accidentally provision the old one-node k3d environment or another VM.
let dockerLauncher;
try {
  dockerLauncher = JSON.parse(await readFile(path.join(cache, "launcher.json"), "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
for (const vm of ["vm1", "vm2"]) {
  if (dockerLauncher?.launcher === "docker-qemu") {
    const info = JSON.parse(run("docker", ["inspect", `itmo-build-deploy-k8s-${vm}`]).stdout)[0];
    assert.equal(info.Id, dockerLauncher.containers.find((entry) => entry.vm === vm).id);
    assert.ok(isCourseLauncher(info));
    assert.ok(info.State.Running);
    continue;
  }
  const metadata = JSON.parse(
    await readFile(`.cache/course/vms/${vm}/native-process.json`, "utf8"),
  );
  assert.equal(
    metadata.cluster_network,
    true,
    "Run -Action Start to boot both VMs with their cluster NICs",
  );
  assert.equal(metadata.accelerator, "tcg", "Use the documented stable TCG mode");
}
const kubectl = process.platform === "win32" ? ".cache/tools/kubectl/kubectl.exe" : "kubectl";
const kube = (args, input) =>
  run(
    kubectl,
    [
      "--kubeconfig",
      kubeconfig,
      "--context",
      context,
      "--request-timeout=60s",
      "-n",
      namespace,
      ...args,
    ],
    { input, timeout: 1500000, secrets },
  );
const apply = (object) => kube(["apply", "-f", "-"], JSON.stringify(object));

if (action === "install") {
  for (const asset of lock.assets) await verifyArtifact(asset);
  for (const [index, vm] of ["vm1", "vm2"].entries()) {
    console.log(`Waiting for ${vm} SSH and cloud-init; TCG boot can take several minutes`);
    await waitFor(
      () =>
        guest(
          vm,
          `test "$(hostname)" = '${twoVMNodes[index]}'\ncloud-init status --wait >/dev/null\n`,
          { timeout: 90000 },
        ),
      `${vm} is not ready`,
      60,
      5000,
    );
    const role = index === 0 ? "server" : "worker";
    const service = index === 0 ? "k3s" : "k3s-agent";
    const installed = guest(
      vm,
      `sudo test -s /etc/systemd/system/${service}.service\nsudo test -s /etc/systemd/system/${service}.service.d/10-itmo-tcg.conf\nsudo sha256sum /usr/local/bin/k3s /etc/rancher/k3s/config.yaml\n`,
      { allowFailure: true, timeout: 120000 },
    );
    const hashes = installed.stdout
      .trim()
      .split(/\r?\n/)
      .map((line) => line.split(/\s+/)[0]);
    const resume =
      installed.status === 0 &&
      hashes[0] === lock.assets.find((asset) => asset.name === "k3s").sha256 &&
      hashes[1] === (await digest(`${configDirectory}/${role}.yaml`));
    if (resume) {
      console.log(`Resuming the already verified ${role} installation in ${vm}`);
      guest(vm, `sudo systemctl start --no-block ${service}\n`);
    } else {
      guest(vm, `install -d -m 0700 ${destination}\n`);
      if (dockerLauncher?.launcher === "docker-qemu") {
        const container = `itmo-build-deploy-k8s-${vm}`;
        run("docker", ["exec", container, "mkdir", "-p", "/tmp/course-downloads"]);
        for (const asset of lock.assets)
          run(
            "docker",
            [
              "cp",
              path.join(downloads, asset.name),
              `${container}:/tmp/course-downloads/${asset.name}`,
            ],
            { timeout: 300000 },
          );
        const running = run(
          "docker",
          ["exec", container, "sh", "-c", "pgrep -f '^python3 -m http.server 8088'"],
          { allowFailure: true },
        );
        if (running.status !== 0)
          run("docker", [
            "exec",
            "-d",
            container,
            "python3",
            "-m",
            "http.server",
            "8088",
            "--bind",
            "127.0.0.1",
            "--directory",
            "/tmp/course-downloads",
          ]);
        for (const asset of lock.assets) {
          console.log(`Delivering verified ${asset.name} to ${vm} over the private QEMU host link`);
          guest(
            vm,
            `curl -fsS --retry 3 --max-time 900 http://10.0.2.2:8088/${asset.name} -o ${destination}/${asset.name}\n`,
            { timeout: 1000000 },
          );
        }
      } else {
        for (const asset of lock.assets)
          toGuest(vm, path.join(downloads, asset.name), `${destination}/${asset.name}`);
      }
      const files = [
        ["scripts/course/setup-two-vm-kubernetes.sh", "setup.sh"],
        [`${configDirectory}/${role}.yaml`, `${role}.yaml`],
      ];
      for (const [source, target] of files) toGuest(vm, source, `${destination}/${target}`);
      const checksums =
        [
          ...lock.assets.map((asset) => `${asset.sha256}  ${asset.name}`),
          ...(await Promise.all(
            files.map(async ([source, target]) => `${await digest(source)}  ${target}`),
          )),
        ].join("\n") + "\n";
      const sumFile = path.join(cache, `${vm}-SHA256SUMS`);
      await writeFile(sumFile, checksums);
      toGuest(vm, sumFile, `${destination}/SHA256SUMS`);
      if (vm === "vm2") {
        const token = guest(
          "vm1",
          "sudo cat /var/lib/rancher/k3s/server/agent-token\n",
        ).stdout.trim();
        assert.match(token, /^K10[a-f0-9]{64}::/);
        assert.ok(!token.includes("\n") && !token.includes("'"));
        secrets.push(token, token.split("::")[1]);
        // Token travels only in SSH stdin and remains mode 0600 on the worker.
        guest(
          "vm2",
          `test "$(hostname)" = '${twoVMNodes[1]}'\nsudo install -d -m 0700 /etc/rancher/k3s\nprintf '%s\\n' '${token}' | sudo sh -c 'umask 077; cat > /etc/rancher/k3s/course-agent-token'\n`,
          { secrets },
        );
      }
      console.log(`Installing pinned K3s ${role} in ${vm}`);
      guest(vm, `sudo sh ${destination}/setup.sh ${role}\n`, { secrets, timeout: 1500000 });
    }
    if (vm === "vm1") {
      await waitFor(
        () =>
          guest(
            "vm1",
            "sudo env GODEBUG=tlsmlkem=0 k3s kubectl --request-timeout=30s get --raw=/readyz\n",
            {
              timeout: 45000,
            },
          ),
        "K3s API has not become ready",
        90,
        5000,
      );
      const credentials = parse(guest("vm1", "sudo cat /etc/rancher/k3s/k3s.yaml\n").stdout);
      assert.equal(credentials.clusters.length, 1);
      assert.equal(credentials.contexts.length, 1);
      credentials.clusters[0].cluster.server = "https://127.0.0.1:3464";
      credentials.contexts[0].name = context;
      credentials.contexts[0].context.namespace = namespace;
      credentials["current-context"] = context;
      await writeFile(kubeconfig, stringify(credentials), { mode: 0o600 });
    }
  }
}
await access(kubeconfig);
const credentials = parse(await readFile(kubeconfig, "utf8"));
assert.equal(credentials["current-context"], context);
assert.equal(credentials.clusters[0].cluster.server, "https://127.0.0.1:3464");
console.log("Waiting for both K3s services and current-boot Kubernetes nodes to report Ready");
await waitFor(
  () => kube(["get", "node", twoVMNodes[1], "-o", "name"]),
  "Worker has not registered",
  90,
  5000,
);
// Reserved role labels are assigned by the administrator, not the kubelet.
kube(["label", "node", twoVMNodes[1], "node-role.kubernetes.io/worker=true", "--overwrite"]);
function readFacts() {
  return ["vm1", "vm2"].map((vm, index) => {
    const service = index === 0 ? "k3s" : "k3s-agent";
    return JSON.parse(
      guest(
        vm,
        `python3 - <<'PY'
import json
import pathlib
import platform
import subprocess

print(json.dumps({
    "hostname": platform.node(),
    "kernel": platform.release(),
    "os": platform.freedesktop_os_release()["PRETTY_NAME"],
    "virtualization": subprocess.check_output(["systemd-detect-virt"], text=True).strip(),
    "service": subprocess.check_output(["systemctl", "is-active", "${service}"], text=True).strip(),
    "boot_id": pathlib.Path("/proc/sys/kernel/random/boot_id").read_text().strip(),
    "machine_id": pathlib.Path("/etc/machine-id").read_text().strip(),
    "dmi_uuid": subprocess.check_output(["sudo", "cat", "/sys/class/dmi/id/product_uuid"], text=True).strip(),
}))
PY
`,
        { secrets, timeout: 90000 },
      ).stdout,
    );
  });
}

const inspected = await waitForTwoVMNodes(
  readFacts,
  () => JSON.parse(kube(["get", "nodes", "-o", "json"]).stdout),
  lock.version,
);
apply({
  apiVersion: "v1",
  kind: "Namespace",
  metadata: {
    name: namespace,
    labels: {
      "pod-security.kubernetes.io/enforce": "restricted",
      "pod-security.kubernetes.io/enforce-version": "v1.35",
    },
  },
});
apply({
  apiVersion: "apps/v1",
  kind: "DaemonSet",
  metadata: { name: "network-probe", namespace },
  spec: {
    selector: { matchLabels: { app: "itmo-build-deploy-network-probe" } },
    template: {
      metadata: { labels: { app: "itmo-build-deploy-network-probe" } },
      spec: {
        nodeSelector: { "itmo-build-deploy/cluster": "two-vm" },
        automountServiceAccountToken: false,
        securityContext: {
          runAsNonRoot: true,
          runAsUser: 65534,
          runAsGroup: 65534,
          fsGroup: 65534,
          seccompProfile: { type: "RuntimeDefault" },
        },
        containers: [
          {
            name: "probe",
            image: lock.probe_image,
            imagePullPolicy: "IfNotPresent",
            command: [
              "sh",
              "-ec",
              'printf "%s\\n" "$NODE_NAME" > /tmp/index.html; exec httpd -f -p 8080 -h /tmp',
            ],
            env: [{ name: "NODE_NAME", valueFrom: { fieldRef: { fieldPath: "spec.nodeName" } } }],
            ports: [{ containerPort: 8080 }],
            securityContext: {
              allowPrivilegeEscalation: false,
              readOnlyRootFilesystem: true,
              capabilities: { drop: ["ALL"] },
            },
            resources: {
              requests: { cpu: "10m", memory: "8Mi" },
              limits: { cpu: "100m", memory: "32Mi" },
            },
            volumeMounts: [{ name: "scratch", mountPath: "/tmp" }],
            readinessProbe: {
              httpGet: { path: "/", port: 8080 },
              initialDelaySeconds: 2,
              timeoutSeconds: 10,
              periodSeconds: 15,
            },
          },
        ],
        volumes: [{ name: "scratch", emptyDir: { sizeLimit: "8Mi" } }],
      },
    },
  },
});
apply({
  apiVersion: "v1",
  kind: "Service",
  metadata: { name: "network-probe", namespace },
  spec: {
    type: "NodePort",
    selector: { app: "itmo-build-deploy-network-probe" },
    ports: [{ port: 8080, targetPort: 8080, nodePort: 30080 }],
  },
});
kube(["rollout", "status", "daemonset/network-probe", "--timeout=1200s"]);
kube(["--namespace=kube-system", "rollout", "status", "deployment/coredns", "--timeout=1200s"]);
const pods = JSON.parse(
  kube(["get", "pods", "-l", "app=itmo-build-deploy-network-probe", "-o", "json"]).stdout,
).items;
assert.equal(pods.length, 2);
assert.deepEqual(pods.map((pod) => pod.spec.nodeName).sort(), [...twoVMNodes]);
const checks = [];
for (const source of pods) {
  const target = pods.find((pod) => pod.spec.nodeName !== source.spec.nodeName);
  assert.ok(source.status.containerStatuses.every((container) => container.ready));
  const direct = kube([
    "exec",
    source.metadata.name,
    "--",
    "wget",
    "-T",
    "30",
    "-qO-",
    `http://${target.status.podIP}:8080/`,
  ]).stdout.trim();
  assert.equal(direct, target.spec.nodeName, "Cross-node pod traffic failed");
  const dns = kube([
    "exec",
    source.metadata.name,
    "--",
    "wget",
    "-T",
    "30",
    "-qO-",
    `http://network-probe.${namespace}.svc.cluster.local:8080/`,
  ]).stdout.trim();
  assert.ok(twoVMNodes.includes(dns), "Service DNS or ClusterIP request failed");
  checks.push({
    source_node: source.spec.nodeName,
    target_node: target.spec.nodeName,
    source_pod: source.metadata.name,
    target_pod: target.metadata.name,
    target_pod_ip: target.status.podIP,
    cross_node_http: true,
    service_dns_http: true,
  });
}
const external = await fetch("http://127.0.0.1:3460/", { signal: AbortSignal.timeout(60000) });
assert.equal(external.status, 200);
assert.ok(twoVMNodes.includes((await external.text()).trim()));
await evidence("kubernetes-two-vm", {
  assignment_date: "2026-10-15",
  version: lock.version,
  environment: "Two full Ubuntu QEMU/TCG guests with distinct kernels",
  namespace,
  nodes: inspected,
  checks,
  host_nodeport_http: 200,
  runtime_verified: true,
  sources: [
    lock.release_url,
    "https://docs.k3s.io/quick-start",
    "https://docs.k3s.io/installation/requirements",
  ],
  scope:
    "Installation, two Ready nodes, distinct guest/boot identities, cross-node pod HTTP, Kubernetes Service DNS and host NodePort. Full MESH deployment on this two-VM cluster is not established by these checks.",
});
console.log(
  "PASS: two independent Ubuntu VMs, two Ready nodes, cross-node pod HTTP, Service DNS and host NodePort",
);
