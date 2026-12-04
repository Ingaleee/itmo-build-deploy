import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

test("CI downloads reuse verified archives and reject a corrupted cache", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "itmo-build-deploy-download-"));
  const script = path.resolve("scripts/ci-tools.sh").replaceAll("\\", "/");
  const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
  const content = Buffer.from("independent pinned archive fixture\n");
  const sha = createHash("sha256").update(content).digest("hex");
  const cache = path.join(root, "host-cache");
  const stored = path.join(cache, "itmo-build-deploy-downloads", sha);
  const output = path.join(root, "checkout", "asset.zip");
  await mkdir(path.dirname(stored), { recursive: true });
  await writeFile(stored, content);

  function fetch() {
    return spawnSync(bash, [
      "-c", 'source "$1"; fetch "$2" "$3" "$4"', "course-download-test",
      script, "https://127.0.0.1:1/unavailable", output.replaceAll("\\", "/"), sha,
    ], {
      env: { ...process.env, RUNNER_TOOL_CACHE: cache.replaceAll("\\", "/") },
      encoding: "utf8", timeout: 15000,
    });
  }

  try {
    const cached = fetch();
    assert.equal(cached.status, 0, cached.stderr);
    assert.deepEqual(await readFile(output), content);

    await rm(output);
    await writeFile(stored, "corrupted cache contents");
    const rejected = fetch();
    assert.equal(rejected.error, undefined);
    assert.notEqual(rejected.status, 0);
    await assert.rejects(readFile(output), { code: "ENOENT" });
  } finally {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith("itmo-build-deploy-download-"));
    await rm(root, { recursive: true, force: true });
  }
});
