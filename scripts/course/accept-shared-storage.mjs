// Exercise the real NFS client boundary before deploying application pods.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { evidence, requireCourseRoot } from "./common.mjs";
import { guest } from "./vm-access.mjs";
await requireCourseRoot();
const id = `${Date.now()}-${randomBytes(8).toString("hex")}`;
const file = `.accept-${id}`;
const rejected = `.root-${id}`;
const target = `/tmp/itmo-build-deploy-nfs-${id}`;
const first = randomBytes(16).toString("hex");
const second = randomBytes(16).toString("hex");
const mounted = (vm, body) =>
  guest(
    vm,
    `test "$(hostname)" = itmo-build-deploy-${vm}
mkdir -m 0700 '${target}'
cleanup() {
  if mountpoint -q '${target}'; then sudo umount '${target}'; fi
  rm -f '${target}.error'
  rmdir '${target}'
}
trap cleanup EXIT
sudo mount -t nfs -o vers=4.2,hard,timeo=20,retrans=2 172.29.240.11:/srv/itmo-build-deploy/files '${target}'
${body}
`,
    { timeout: 180000 },
  ).stdout.trim();
const asApp = (command) =>
  `sudo setpriv --reuid=10001 --regid=10001 --clear-groups sh -c '${command}'`;
try {
  assert.equal(
    mounted(
      "vm1",
      `${asApp(`umask 077; printf %s ${first} > ${target}/${file}`)}
${asApp(`stat -c %u:%g ${target}/${file}`)}`,
    ),
    "10001:10001",
  );
  assert.equal(
    mounted(
      "vm2",
      `${asApp(`test "$(cat ${target}/${file})" = ${first}; printf %s ${second} > ${target}/${file}`)}
if sudo env LC_ALL=C touch '${target}/${rejected}' 2>'${target}.error'; then
  echo 'NFS unexpectedly allowed root write' >&2; exit 1
fi
grep -q 'Permission denied' '${target}.error'
rm '${target}.error'
printf 'cross-node-write-and-root-denial-ok'`,
    ),
    "cross-node-write-and-root-denial-ok",
  );
  assert.equal(mounted("vm1", asApp(`cat ${target}/${file}`)), second);
} finally {
  // Only this invocation's two unique names; no recursive cleanup or application data.
  guest(
    "vm1",
    `test "$(hostname)" = itmo-build-deploy-vm1
sudo rm -f -- '/srv/itmo-build-deploy/files/${file}' '/srv/itmo-build-deploy/files/${rejected}'
`,
    { timeout: 90000 },
  );
}
await evidence("shared-storage-acceptance", {
  environment: "Actual NFSv4.2 mounts from both dedicated Ubuntu guests",
  export: "172.29.240.11:/srv/itmo-build-deploy/files",
  application_uid: 10001,
  application_gid: 10001,
  writer_uid_gid: "10001:10001",
  vm1_write_vm2_read: true,
  vm2_write_vm1_read: true,
  root_write_denied_with_eacces: true,
  temporary_files_and_mounts_cleaned: true,
  scope:
    "Independent client mounts, two-way file visibility under the application identity and root-squash rejection. Does not establish Kubernetes PVC mounting or application pod replacement persistence.",
});
console.log("PASS: two-way NFS file visibility, application ownership and root write rejection");
