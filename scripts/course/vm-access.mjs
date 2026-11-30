import assert from "node:assert/strict";
import path from "node:path";
import { run } from "./common.mjs";
function options(vm) {
  assert.ok(["vm1", "vm2"].includes(vm));
  return [
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=30",
    "-o",
    "KexAlgorithms=curve25519-sha256",
    "-o",
    "Ciphers=aes128-gcm@openssh.com",
    "-o",
    "ServerAliveInterval=30",
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    `UserKnownHostsFile="${path.resolve(".cache/course/vms/known_hosts").replaceAll("\\", "/")}"`,
    "-i",
    path.resolve(".cache/course/vms/id_ed25519"),
  ];
}
export function guest(vm, script, settings = {}) {
  return run(
    "ssh",
    [...options(vm), "-p", vm === "vm1" ? "3421" : "3422", "student@127.0.0.1", "sh -s"],
    {
      input: "set -eu\n" + script,
      timeout: 1200000,
      ...settings,
    },
  );
}
export function toGuest(vm, file, target) {
  assert.match(target, /^\/home\/student\/[a-zA-Z0-9_.\/-]+$/);
  return run(
    "scp",
    [...options(vm), "-P", vm === "vm1" ? "3421" : "3422", file, "student@127.0.0.1:" + target],
    { timeout: 600000 },
  );
}
