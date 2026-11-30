import assert from "node:assert/strict";
import { test } from "node:test";
import { requireWorkspaceDisk, requireWindowsHeadroom } from "./resource-guard.mjs";

test("build preflight rejects a full backing volume before creating runner state", () => {
  assert.throws(() => requireWorkspaceDisk(20, { bavail: 0, bsize: 4096 }), /0.0 GiB free/);
  assert.throws(
    () => requireWorkspaceDisk(20, { bavail: 19 * 2 ** 18, bsize: 4096 }),
    /20 GiB required/,
  );
  assert.deepEqual(requireWorkspaceDisk(20, { bavail: 20 * 2 ** 18, bsize: 4096 }), {
    availableGiB: 20,
    minimumGiB: 20,
  });
});

test("WSL guest memory is not charged again against Windows free RAM", () => {
  assert.doesNotThrow(() => requireWindowsHeadroom(1024 * 1024 ** 2));
  assert.throws(() => requireWindowsHeadroom(511 * 1024 ** 2), /512 MiB/);
});
