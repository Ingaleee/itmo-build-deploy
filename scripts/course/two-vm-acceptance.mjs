import assert from "node:assert/strict";
import { waitFor } from "./common.mjs";

export const twoVMNodes = ["itmo-build-deploy-vm1", "itmo-build-deploy-vm2"];
export const twoVMAddresses = ["172.29.240.11", "172.29.240.12"];

export async function waitForTwoVMNodes(
  readFacts,
  readNodes,
  version,
  attempts = 90,
  delay = 5000,
) {
  return waitFor(
    async () => {
      const facts = await readFacts();
      const nodes = await readNodes();

      return validateTwoVMNodes(nodes, facts, version);
    },
    "Both K3s services and Kubernetes nodes must be ready for the current guest boots",
    attempts,
    delay,
  );
}

// A pair of pods/containers on one kernel must never count as two Ubuntu VMs.
export function validateTwoVMNodes(nodes, facts, version) {
  assert.equal(nodes.items?.length, 2, "Exactly two nodes are required");
  assert.equal(facts.length, 2, "Both guests must be inspected over SSH");
  const summary = [];
  for (let index = 0; index < 2; index++) {
    const name = twoVMNodes[index];
    const node = nodes.items.find((item) => item.metadata.name === name);
    const guest = facts.find((item) => item.hostname === name);
    assert.ok(node && guest, "Unexpected Kubernetes node or SSH guest");
    assert.ok(
      ["qemu", "kvm"].includes(guest.virtualization),
      "A full QEMU guest is required, using TCG or KVM",
    );
    assert.equal(guest.service, "active", "K3s service must be active");
    for (const field of ["boot_id", "dmi_uuid"]) {
      assert.match(guest[field], /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i);
    }
    assert.match(guest.machine_id, /^[a-f0-9]{32}$/i);
    assert.ok(node.status.conditions.some((c) => c.type === "Ready" && c.status === "True"));
    assert.equal(node.metadata.labels["itmo-build-deploy/cluster"], "two-vm");
    assert.ok(
      node.status.addresses.some(
        (a) => a.type === "InternalIP" && a.address === twoVMAddresses[index],
      ),
    );
    assert.equal(node.status.nodeInfo.kubeletVersion, version);
    assert.equal(node.status.nodeInfo.architecture, "amd64");
    assert.equal(node.status.nodeInfo.operatingSystem, "linux");
    assert.match(node.status.nodeInfo.containerRuntimeVersion, /^containerd:\/\//);
    assert.equal(node.status.nodeInfo.bootID.toLowerCase(), guest.boot_id.toLowerCase());
    assert.equal(node.status.nodeInfo.machineID.toLowerCase(), guest.machine_id.toLowerCase());
    assert.equal(node.status.nodeInfo.systemUUID.toLowerCase(), guest.dmi_uuid.toLowerCase());
    if (index === 0) {
      assert.ok(Object.hasOwn(node.metadata.labels, "node-role.kubernetes.io/control-plane"));
    } else {
      assert.ok(Object.hasOwn(node.metadata.labels, "node-role.kubernetes.io/worker"));
    }
    summary.push({
      name,
      internal_ip: twoVMAddresses[index],
      ready: true,
      role: index === 0 ? "control-plane" : "worker",
      ...guest,
      kubelet_version: node.status.nodeInfo.kubeletVersion,
      container_runtime: node.status.nodeInfo.containerRuntimeVersion,
    });
  }
  for (const field of ["boot_id", "machine_id", "dmi_uuid"]) {
    assert.notEqual(
      summary[0][field].toLowerCase(),
      summary[1][field].toLowerCase(),
      `Guests share ${field}`,
    );
  }
  return summary;
}
