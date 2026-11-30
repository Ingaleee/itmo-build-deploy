import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCIEngine } from "./ci-engine.mjs";
test("a correct name alone cannot authorize a shared or rootful CI engine", () => {
  const good = {
    Name: "itmo-build-deploy-ci",
    SecurityOptions: ["name=rootless"],
    DockerRootDir: "/home/student/.local/share/docker",
  };
  validateCIEngine(good);
  assert.throws(() => validateCIEngine({ ...good, Name: "docker-desktop" }));
  assert.throws(() => validateCIEngine({ ...good, SecurityOptions: [] }));
  assert.throws(() => validateCIEngine({ ...good, DockerRootDir: "/var/lib/docker" }));
});
