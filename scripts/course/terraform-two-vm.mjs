import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, copyFile } from "node:fs/promises";
import { run, evidence } from "./common.mjs";

export function isCourseLauncher(info) {
  const labels = info.Config.Labels || {};
  return (
    labels["itmo.owner"] === "terraform-two-vm" ||
    labels["com.docker.compose.project"] === "itmo-build-deploy-k8s-vms"
  );
}

export async function provisionTwoVMs() {
  const directory = "infra/course/kubernetes-two-vm/terraform";
  const terraform =
    process.platform === "win32" ? ".cache/tools/terraform/terraform.exe" : "terraform";
  const cache = path.resolve(".cache/course/kubernetes-two-vm");
  await mkdir(cache, { recursive: true });
  await copyFile("infra/course/terraform/.terraform.lock.hcl", `${directory}/.terraform.lock.hcl`);
  const state = path.join(cache, "terraform.tfstate");
  const args = [`-chdir=${directory}`];
  run(terraform, [
    ...args,
    "init",
    "-input=false",
    `-plugin-dir=${path.resolve("infra/course/terraform/.terraform/providers")}`,
  ]);
  const variables = [
    `-var=runtime_path=${path.resolve(".cache/course/vms").replaceAll("\\", "/")}`,
  ];
  const inspect = (name) => {
    const result = run("docker", ["inspect", name], { allowFailure: true });
    return result.status === 0 ? JSON.parse(result.stdout)[0] : null;
  };
  // Migrate only our stopped Compose launchers. The qcow2/seed/key directory is
  // never deleted. Foreign names or an active guest abort before mutation.
  const migrated = [];
  for (const vm of ["vm1", "vm2"]) {
    const name = `itmo-build-deploy-k8s-${vm}`;
    const info = inspect(name);
    if (!info) continue;
    assert.ok(isCourseLauncher(info), "Refuse a launcher owned by another project");
    assert.ok(!info.State.Running, "Cleanly shut down both guests before provisioning");
    if (info.Config.Labels?.["itmo.owner"] !== "terraform-two-vm") {
      run("docker", ["rm", name]);
      migrated.push({ name, previous_id: info.Id });
    }
  }
  const current = run(terraform, [...args, "state", "list", `-state=${state}`], {
    allowFailure: true,
  }).stdout;
  const network = run("docker", ["network", "inspect", "itmo-build-deploy-k8s-vms"], {
    allowFailure: true,
  });
  if (network.status === 0 && !current.includes("docker_network.cluster")) {
    const info = JSON.parse(network.stdout)[0];
    assert.ok(
      info.Labels?.["itmo.course"] === "build-deploy" ||
        info.Labels?.["com.docker.compose.project"] === "itmo-build-deploy-k8s-vms",
    );
    assert.equal(
      Object.keys(info.Containers || {}).length,
      0,
      "Do not import a network with unmanaged endpoints",
    );
    run(terraform, [
      ...args,
      "import",
      "-input=false",
      `-state=${state}`,
      ...variables,
      "docker_network.cluster",
      info.Id,
    ]);
  }
  const planned = run(
    terraform,
    [...args, "plan", "-input=false", `-state=${state}`, ...variables, "-detailed-exitcode"],
    { allowFailure: true },
  );
  assert.ok([0, 2].includes(planned.status), planned.stderr);
  run(terraform, [
    ...args,
    "apply",
    "-input=false",
    "-auto-approve",
    `-state=${state}`,
    ...variables,
  ]);
  const repeated = run(
    terraform,
    [...args, "plan", "-input=false", `-state=${state}`, ...variables, "-detailed-exitcode"],
    { allowFailure: true },
  );
  assert.equal(repeated.status, 0, "The second Terraform plan must contain no changes");
  const output = JSON.parse(
    run(terraform, [...args, "output", `-state=${state}`, "-json", "guests"]).stdout,
  );
  await evidence("terraform-two-vm", {
    environment: "Two full Ubuntu guests in Terraform-managed local QEMU launchers",
    guests: output,
    migrated_stopped_launchers: migrated,
    second_plan_exitcode: repeated.status,
    scope:
      "Terraform creates the network and both launchers; persistent guest disks are external and preserved. Guest boot, Kubernetes and application acceptance are separate checks. No cloud resources or charges.",
  });
}
