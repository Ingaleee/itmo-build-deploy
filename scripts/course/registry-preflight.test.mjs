import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import os from "node:os";

test("deployment validates read-only credentials before contacting infrastructure", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "itmo-build-deploy-registry-"));
  assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(directory).startsWith("itmo-build-deploy-registry-"));
  const file = path.join(directory, "pull.json");
  const valid = {
    username: "course-reader",
    token: "fixture-value-never-a-real-token",
    scopes: ["read_registry"],
    expires_at: "2099-01-06T00:00:00Z",
  };
  try {
    for (const [credentials, expected, environment = {}] of [
      [{ ...valid, scopes: ["read_registry", "write_registry"] }, /requires a read-only/],
      [{ ...valid, expires_at: "2000-01-01T00:00:00Z" }, /token has expired/],
      [{ ...valid, expires_at: "invalid" }, /token has expired/],
      [{ ...valid, token: { value: "invalid-type" } }, /credentials are incomplete/],
      [`{"token":"${valid.token}",`, /credential file is not valid JSON/],
      [valid, /Specify the host/, { COURSE_REGISTRY_HOST: "" }],
      [valid, /Set course image refs before deployment/],
    ]) {
      await writeFile(
        file,
        "\uFEFF" + (typeof credentials === "string" ? credentials : JSON.stringify(credentials)),
        { mode: 0o600 },
      );
      const result = spawnSync(process.execPath, ["scripts/course/kubernetes.mjs"], {
        encoding: "utf8",
        timeout: 30000,
        env: {
          ...process.env,
          COURSE_REGISTRY_CREDENTIALS_FILE: file,
          COURSE_REGISTRY_HOST: "registry.gitlab.com",
          COURSE_API_IMAGE: "",
          COURSE_WEB_IMAGE: "",
          COURSE_POSTGRES_IMAGE: "",
          ...environment,
        },
      });
      assert.equal(result.error, undefined);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, expected);
      assert.ok(
        !result.stderr.includes(valid.token),
        "A rejected deployment must not print credentials",
      );
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
