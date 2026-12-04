import assert from "node:assert/strict";
import test from "node:test";
import {
  twoVMNodes,
  twoVMAddresses,
  validateTwoVMNodes,
  waitForTwoVMNodes,
} from "./two-vm-acceptance.mjs";

function fixture() {
  const facts = twoVMNodes.map((hostname, index) => ({
    hostname,
    virtualization: "qemu",
    service: "active",
    machine_id: String(index + 1).repeat(32),
    boot_id: `12345678-1234-1234-1234-${String(index + 1).repeat(12)}`,
    dmi_uuid: `87654321-4321-4321-4321-${String(index + 1).repeat(12)}`,
  }));
  const nodes = {
    items: facts.map((guest, index) => ({
      metadata: {
        name: guest.hostname,
        labels: {
          "itmo-build-deploy/cluster": "two-vm",
          [index === 0
            ? "node-role.kubernetes.io/control-plane"
            : "node-role.kubernetes.io/worker"]: "true",
        },
      },
      status: {
        conditions: [{ type: "Ready", status: "True" }],
        addresses: [{ type: "InternalIP", address: twoVMAddresses[index] }],
        nodeInfo: {
          kubeletVersion: "v1.35.5+k3s1",
          architecture: "amd64",
          operatingSystem: "linux",
          containerRuntimeVersion: "containerd://2.2.3-k3s1",
          bootID: guest.boot_id,
          machineID: guest.machine_id,
          systemUUID: guest.dmi_uuid,
        },
      },
    })),
  };
  return { facts, nodes };
}
const verify = ({ nodes, facts }) => validateTwoVMNodes(nodes, facts, "v1.35.5+k3s1");

test("acceptance requires two Ready nodes matching two independently inspected guests", () => {
  assert.deepEqual(
    verify(fixture()).map((node) => node.name),
    [...twoVMNodes],
  );
});
test("the original one-node cluster cannot satisfy the new assignment", () => {
  const input = fixture();
  input.nodes.items.pop();
  assert.throws(() => verify(input), /Exactly two nodes/);
});
test("KVM-accelerated guests retain independent kernel, machine and boot identities", () => {
  const input = fixture();
  for (const guest of input.facts) {
    guest.virtualization = "kvm";
  }

  assert.deepEqual(
    verify(input).map((node) => node.virtualization),
    ["kvm", "kvm"],
  );

  input.nodes.items[1].status.nodeInfo.bootID = input.facts[0].boot_id;
  assert.throws(() => verify(input));
});
for (const [field, nodeField] of [
  ["boot_id", "bootID"],
  ["machine_id", "machineID"],
  ["dmi_uuid", "systemUUID"],
])
  test(`two node names sharing ${field} cannot stand in for separate machines`, () => {
    const input = fixture();
    input.facts[1][field] = input.facts[0][field];
    input.nodes.items[1].status.nodeInfo[nodeField] = input.facts[0][field];
    assert.throws(() => verify(input), new RegExp("Guests share " + field));
  });
test("an unready worker is not a completed cluster", () => {
  const input = fixture();
  input.nodes.items[1].status.conditions[0].status = "False";
  assert.throws(() => verify(input));
});
test("two containers without full QEMU guests are rejected", () => {
  const input = fixture();
  input.facts[1].virtualization = "docker";
  assert.throws(() => verify(input), /full QEMU guest/);
});
test("SSH facts from a different VM cannot validate a Kubernetes node", () => {
  const input = fixture();
  input.nodes.items[1].status.nodeInfo.bootID = input.facts[0].boot_id;
  assert.throws(() => verify(input));
});
test("both distinct internal IPs and the worker role are mandatory", () => {
  const addresses = fixture();
  addresses.nodes.items[1].status.addresses[0].address = twoVMAddresses[0];
  assert.throws(() => verify(addresses));
  const role = fixture();
  delete role.nodes.items[1].metadata.labels["node-role.kubernetes.io/worker"];
  assert.throws(() => verify(role));
});

test("a worker still starting over SSH is retried before accepting Kubernetes Ready", async () => {
  const input = fixture();
  let factsReads = 0;
  let nodeReads = 0;

  const inspected = await waitForTwoVMNodes(
    () => {
      factsReads++;
      if (factsReads === 1) {
        throw new Error("systemctl is-active k3s-agent exited with status 3");
      }

      return input.facts;
    },
    () => {
      nodeReads++;

      return input.nodes;
    },
    "v1.35.5+k3s1",
    2,
    1,
  );

  assert.equal(factsReads, 2);
  assert.equal(nodeReads, 1);
  assert.deepEqual(
    inspected.map((node) => node.name),
    [...twoVMNodes],
  );
});

test("Ready from a previous boot is retried until both current guest identities are registered", async () => {
  const input = fixture();
  const staleNodes = structuredClone(input.nodes);
  staleNodes.items[1].status.nodeInfo.bootID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  let nodeReads = 0;

  const inspected = await waitForTwoVMNodes(
    () => input.facts,
    () => {
      nodeReads++;

      return nodeReads === 1 ? staleNodes : input.nodes;
    },
    "v1.35.5+k3s1",
    2,
    1,
  );

  assert.equal(nodeReads, 2);
  assert.equal(inspected[1].boot_id, input.facts[1].boot_id);
});

test("a persistently inactive service or stale boot cannot finish cluster verification", async () => {
  for (const failure of ["inactive-service", "previous-boot"]) {
    const input = fixture();
    if (failure === "inactive-service") {
      input.facts[1].service = "activating";
    } else {
      input.nodes.items[1].status.nodeInfo.bootID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    }

    await assert.rejects(
      waitForTwoVMNodes(
        () => input.facts,
        () => input.nodes,
        "v1.35.5+k3s1",
        2,
        1,
      ),
      /Both K3s services and Kubernetes nodes must be ready for the current guest boots/,
    );
  }
});
