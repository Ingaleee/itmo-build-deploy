import assert from "node:assert/strict";
import path from "node:path";
import { run, requireCourseRoot, evidence } from "./common.mjs";
await requireCourseRoot();
const results = [];
for (const pass of [1, 2]) {
  const result = run(
    "docker",
    [
      "run",
      "--rm",
      "--name",
      "itmo-build-deploy-storage-ansible",
      "--memory",
      "384m",
      "--network",
      "itmo-build-deploy-k8s-vms",
      "--mount",
      `type=bind,source=${path.resolve(".")},target=/source,readonly`,
      "--entrypoint",
      "/bin/sh",
      "itmo-build-deploy-vm:0.1.0",
      "-c",
      "set -eu; umask 077; cp /source/.cache/course/vms/id_ed25519 /tmp/course_key; cd /source; exec ansible-playbook -i infra/course/ansible/kubernetes-inventory.yml --private-key /tmp/course_key infra/course/ansible/kubernetes-storage.yml",
    ],
    { timeout: 1800000 },
  );
  assert.match(result.stdout, /failed=0/);
  if (pass === 2)
    assert.equal(
      (result.stdout.match(/changed=0\s+unreachable=0\s+failed=0/g) || []).length,
      2,
      "Both guests must be idempotent",
    );
  results.push({ pass, failed: 0, idempotent: pass === 2 });
  console.log(`Shared storage Ansible pass ${pass} succeeded`);
}
await import("./accept-shared-storage.mjs");
await evidence("ansible-storage", {
  environment: "Two dedicated Ubuntu guests; ephemeral Ansible control container",
  results,
  client_acceptance_evidence: "shared-storage-acceptance.json",
  scope:
    "NFS client on both guests, dedicated root-squashed export on VM1 for the two guest IPs, repeat apply changed=0. Cross-node mounted-file persistence is checked by application acceptance.",
});
