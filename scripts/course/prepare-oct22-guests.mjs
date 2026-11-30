import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evidence, requireCourseRoot } from "./common.mjs";
import { guest } from "./vm-access.mjs";

export async function preparePracticeImages() {
  await requireCourseRoot();
  const lock = JSON.parse(await readFile("infra/course/kubernetes-oct22/images.lock.json", "utf8"));
  const checked = [];
  for (const vm of ["vm1", "vm2"]) {
    guest(
      vm,
      `test "$(hostname)" = itmo-build-deploy-${vm}\ntest "$(systemd-detect-virt)" = qemu\nsystemctl is-active --quiet ${vm === "vm1" ? "k3s" : "k3s-agent"}\n`,
      { timeout: 120000 },
    );
    const refs = Object.entries(vm === "vm1" ? lock.images : { nginx: lock.images.nginx }).map(
      ([key, image]) => {
        assert.match(
          image,
          /^docker\.io\/(kubernetesui|library)\/[a-z-]+:[a-zA-Z0-9.-]+@sha256:[a-f0-9]{64}$/,
        );
        return { key, ref: image.split("@")[0].replace(/:[^/]+$/, "") + "@" + image.split("@")[1] };
      },
    );
    const ready = () =>
      new Set(
        guest(
          vm,
          `test "$(hostname)" = itmo-build-deploy-${vm}\ntest "$(systemd-detect-virt)" = qemu\nsudo k3s ctr images check --quiet ${refs.map(({ ref }) => `'name==${ref}'`).join(" ")}\n`,
          { timeout: 120000, allowFailure: true },
        )
          .stdout.trim()
          .split(/\r?\n/),
      );
    let available = ready();
    if (!refs.every(({ ref }) => available.has(ref))) {
      // Docker save of digest-only refs can omit names. A pinned local pull
      // registers the canonical digest ref and unpacks cached layers outside
      // kubelet's short CRI pull timeout. Never substitute a mutable tag.
      for (const { key, ref } of refs) {
        if (available.has(ref)) continue;
        console.log(`Registering and unpacking ${key} on ${vm}`);
        guest(
          vm,
          `test "$(hostname)" = itmo-build-deploy-${vm}\ntest "$(systemd-detect-virt)" = qemu\nsudo env GODEBUG=tlsmlkem=0 k3s ctr images pull --local --platform linux/amd64 '${ref}' > /home/student/itmo-build-deploy-k3s/pull-${key}.log 2>&1\n`,
          { timeout: 1500000 },
        );
      }
      available = ready();
    }
    assert.ok(
      refs.every(({ ref }) => available.has(ref)),
      `${vm}: all pinned images must be downloaded and unpacked`,
    );
    checked.push({
      vm,
      images: refs.map(({ key, ref }) => ({ key, ref, content_complete: true, unpacked: true })),
    });
    console.log(`${vm}: required pinned images are complete and unpacked`);
  }
  await evidence("kubernetes-practice-images", {
    guests: checked,
    scope:
      "Pinned public image content, canonical references and unpacked snapshots verified with ctr images check --quiet. This does not establish workload readiness or browser login.",
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await preparePracticeImages();
