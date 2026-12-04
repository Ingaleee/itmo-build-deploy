import assert from "node:assert/strict";
import { access, readFile, writeFile, mkdir } from "node:fs/promises";
import { requireCourseRoot, run, waitFor } from "./common.mjs";
import {
  requireDockerMemory,
  requireWorkspaceDisk,
  requireWindowsHeadroom,
} from "./resource-guard.mjs";
import { guest } from "./vm-access.mjs";
import { provisionTwoVMs, isCourseLauncher } from "./terraform-two-vm.mjs";
import { selectVMAccelerator } from "./two-vm-accelerator.mjs";
await requireCourseRoot();
const action = process.argv[2];
assert.ok(["start", "stop"].includes(action));
const container = (vm) => `itmo-build-deploy-k8s-${vm}`;
const inspect = (name) => {
  const result = run("docker", ["inspect", name], { allowFailure: true });
  return result.status === 0 ? JSON.parse(result.stdout)[0] : null;
};
if (action === "start") {
  // Existing guest disks need a smaller boot reserve than a fresh CI image build.
  requireWorkspaceDisk(4);
  const runningGuests = ["vm1", "vm2"].filter((vm) => inspect(container(vm))?.State.Running);
  if (runningGuests.length === 2) {
    for (const vm of runningGuests) {
      assert.equal(
        inspect(container(vm)).Config.Labels?.["itmo.owner"],
        "terraform-two-vm",
        "Cleanly stop previous launchers before migrating to Terraform",
      );
    }
    console.log(
      "Both course guests are already running. Use Install/Verify; cleanly Stop before applying launcher changes.",
    );
    process.exit(0);
  }
  assert.equal(
    runningGuests.length,
    0,
    "Only one guest is running. Shut the course guests down cleanly before changing launchers.",
  );
  // 2 x 2048 MiB guests plus 2 x 448 MiB QEMU overhead, including a 256 MiB
  // translation cache per guest. Windows and WSL share the physical host.
  requireDockerMemory(4992);
  if (process.platform === "win32") {
    requireWindowsHeadroom();
  }
  for (const vm of ["vm1", "vm2"]) {
    await access(`.cache/course/vms/${vm}/disk.qcow2`);
    assert.ok(
      !inspect(`itmo-build-deploy-${vm}`)?.State.Running,
      "Old course launcher has the same disk open",
    );
    try {
      const metadata = JSON.parse(
        await readFile(`.cache/course/vms/${vm}/native-process.json`, "utf8"),
      );
      const code = `$p=Get-Process -Id ${Number(metadata.pid)} -ErrorAction SilentlyContinue; if($p -and $p.Path -like '*qemu-system*'){exit 1}; exit 0`;
      assert.equal(
        run("pwsh", ["-NoProfile", "-Command", code], { allowFailure: true }).status,
        0,
        "A native QEMU may have the same disk open",
      );
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw error;
      }
    }
    const existing = inspect(container(vm));
    if (existing) {
      assert.ok(isCourseLauncher(existing));
    }
  }
  run(
    "docker",
    [
      "build",
      "-f",
      "infra/course/kubernetes-two-vm/Dockerfile.launcher",
      "-t",
      "itmo-build-deploy-k8s-launcher:0.1.0",
      ".",
    ],
    { timeout: 300000 },
  );
  const accelerator = selectVMAccelerator();
  console.log(`Verified guest accelerator: ${accelerator}`);
  await provisionTwoVMs(accelerator);
  run("docker", ["start", container("vm1")]);
  // Read the listening socket without connecting to it: QEMU expects exactly
  // one Ethernet peer, and a TCP health-check would consume that connection.
  await waitFor(
    () =>
      run("docker", [
        "exec",
        container("vm1"),
        "sh",
        "-c",
        "grep -Eq ':0D8D [^ ]+ 0A ' /proc/net/tcp",
      ]),
    "QEMU VM1 Ethernet listener not ready",
    40,
    1000,
  );
  run("docker", ["start", container("vm2")]);
  await mkdir(".cache/course/kubernetes-two-vm", { recursive: true });
  await writeFile(
    ".cache/course/kubernetes-two-vm/launcher.json",
    JSON.stringify(
      {
        launcher: "docker-qemu",
        accelerator,
        containers: ["vm1", "vm2"].map((vm) => ({ vm, id: inspect(container(vm)).Id })),
        scope:
          "Containers launch full QEMU guests with independent kernels and disks, not containerized Kubernetes nodes.",
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Two full QEMU Ubuntu guests started inside the existing Linux memory budget. Next: -Action Install.",
  );
} else {
  for (const vm of ["vm2", "vm1"]) {
    const info = inspect(container(vm));
    if (!info?.State.Running) {
      continue;
    }
    assert.ok(isCourseLauncher(info));
    guest(
      vm,
      `test "$(hostname)" = itmo-build-deploy-${vm}\nstate=$(systemctl is-system-running 2>/dev/null || true)\nif [ "$state" != stopping ]; then sudo shutdown -h now; fi\n`,
    );
    await waitFor(
      () => assert.ok(!inspect(container(vm)).State.Running),
      `${vm} has not shut down`,
      360,
      1000,
    );
  }
  console.log("Both course guests shut down cleanly; disks and cluster state preserved.");
}
