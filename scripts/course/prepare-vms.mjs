import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
const root = path.resolve(".cache/course/vms");
await mkdir(root, { recursive: true });
const key = path.join(root, "id_ed25519");
try {
  await access(key);
} catch {
  execFileSync("ssh-keygen", [
    "-q",
    "-t",
    "ed25519",
    "-N",
    "",
    "-C",
    "itmo-build-deploy-course",
    "-f",
    key,
  ]);
}
const publicKey = (await readFile(key + ".pub", "utf8")).trim();
for (const vm of ["vm1", "vm2"]) {
  await mkdir(path.join(root, vm), { recursive: true });
  const userData = `#cloud-config
hostname: itmo-build-deploy-${vm}
users:
  - name: student
    groups: [sudo]
    sudo: ['ALL=(ALL) NOPASSWD:ALL']
    shell: /bin/bash
    lock_passwd: true
    ssh_authorized_keys:
      - ${publicKey}
ssh_pwauth: false
disable_root: true
package_update: false
runcmd:
  - [systemctl, enable, --now, ssh]
`;
  await writeFile(path.join(root, vm, "user-data"), userData);
  try {
    await access(path.join(root, vm, "meta-data"));
  } catch {
    await writeFile(
      path.join(root, vm, "meta-data"),
      `instance-id: itmo-build-deploy-${vm}-${randomBytes(4).toString("hex")}\nlocal-hostname: itmo-build-deploy-${vm}\n`,
    );
  }
}
await writeFile(
  "infra/course/terraform/runtime.auto.tfvars",
  `runtime_path = ${JSON.stringify(root.replaceAll("\\", "/"))}\n${process.platform === "win32" ? "" : 'docker_host = "unix:///var/run/docker.sock"\n'}`,
);
console.log(
  "Prepared SSH keys and cloud-init for isolated QEMU Ubuntu guests; runtime material is ignored by Git.",
);
