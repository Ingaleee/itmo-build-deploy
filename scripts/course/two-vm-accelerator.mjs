import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { run } from "./common.mjs";

export function selectVMAccelerator(requested = process.env.COURSE_VM_ACCELERATOR || "auto") {
  assert.ok(["auto", "kvm", "tcg"].includes(requested), "Use auto, kvm or tcg");
  if (requested === "tcg") {
    return "tcg";
  }

  // Device presence alone does not prove that nested virtualization works.
  // Ask a paused diskless QEMU guest, without mounting any coursework disk.
  const probe = `itmo-build-deploy-kvm-probe-${randomUUID()}`;
  const commands = [
    { execute: "qmp_capabilities", id: "capabilities" },
    { execute: "query-kvm", id: "hardware" },
    { execute: "quit", id: "quit" },
  ];
  let result;
  try {
    result = run(
      "docker",
      [
        "run",
        "--rm",
        "-i",
        "--name",
        probe,
        "--network",
        "none",
        "--memory",
        "256m",
        "--memory-swap",
        "256m",
        "--device",
        "/dev/kvm",
        "--entrypoint",
        "qemu-system-x86_64",
        "itmo-build-deploy-k8s-launcher:0.1.0",
        "-machine",
        "q35,accel=kvm",
        "-cpu",
        "host",
        "-m",
        "128",
        "-smp",
        "1",
        "-nodefaults",
        "-display",
        "none",
        "-serial",
        "none",
        "-monitor",
        "none",
        "-qmp",
        "stdio",
        "-S",
      ],
      {
        input: commands.map((command) => JSON.stringify(command) + "\n").join(""),
        timeout: 30000,
        allowFailure: true,
      },
    );
  } finally {
    run("docker", ["rm", "-f", probe], { allowFailure: true });
  }

  if (result.status === 0) {
    const responses = result.stdout
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line));
    const hardware = responses.find((response) => response.id === "hardware")?.return;
    assert.deepEqual(hardware, { enabled: true, present: true }, "KVM was not enabled");

    return "kvm";
  }

  assert.notEqual(requested, "kvm", "KVM is unavailable; load the matching host KVM module first");
  console.warn("Hardware KVM probe failed; using slower TCG software emulation");

  return "tcg";
}
