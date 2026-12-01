import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { validateCompose, validateWorkflow } from "./config-validation.mjs";
import { parseEnv, redact } from "./common.mjs";

test("reject a copied source container, exposed host port or socket mount", async () => {
  const base = parse(await readFile("infra/course/compose.yaml", "utf8"), { merge: true });
  validateCompose(base);
  for (const mutate of [
    (c) => {
      c.name = "mesh-showcase";
    },
    (c) => {
      c.services.api.ports = ["3401:3000"];
    },
    (c) => {
      c.services.api.volumes.push("/var/run/docker.sock:/var/run/docker.sock");
    },
    (c) => {
      c.services.api.image = "mesh-showcase-api:latest";
    },
  ]) {
    const copy = structuredClone(base);
    mutate(copy);
    assert.throws(() => validateCompose(copy));
  }
});
test("reject publishing pull-request images or skipping backend tests", async () => {
  const base = parse(await readFile(".github/workflows/course.yml", "utf8"));
  validateWorkflow(base);
  const push = structuredClone(base);
  push.jobs.images.steps.find((s) => s.id === "api").with.push = "true";
  assert.throws(() => validateWorkflow(push));
  const mutable = structuredClone(base);
  mutable.jobs.images.steps.find((s) => s.id === "api").with.tags =
    "ghcr.io/ingaleee/itmo-build-deploy-api:latest";
  assert.throws(() => validateWorkflow(mutable));
  const persistent = structuredClone(base);
  persistent.jobs.kubernetes.steps.push({ run: "k3d cluster delete itmo-build-deploy-course" });
  assert.throws(() => validateWorkflow(persistent));
  const gate = structuredClone(base);
  gate.jobs.images.needs = "lint";
  assert.throws(() => validateWorkflow(gate));
  const unpublished = structuredClone(base);
  unpublished.jobs.kubernetes.env.COURSE_API_IMAGE =
    "gitverse.ru/ingale/itmo-build-deploy-api@${{ needs.images.outputs.api }}";
  assert.throws(() => validateWorkflow(unpublished), /repository published/);
  const wrongDigest = structuredClone(base);
  wrongDigest.jobs.kubernetes.env.COURSE_API_IMAGE =
    wrongDigest.jobs.kubernetes.env.COURSE_API_IMAGE.replace("outputs.api", "outputs.web");
  assert.throws(() => validateWorkflow(wrongDigest));
});
test("environment parsing preserves equals signs and rejects duplicate keys", () => {
  assert.deepEqual(parseEnv("# comment\r\nA=contains=equals\r\n"), { A: "contains=equals" });
  assert.throws(() => parseEnv("A=one\nA=two\n"));
  assert.equal(
    redact("postgres://student:secret@db:5432/course"),
    "postgres://student:[REDACTED]@db:5432/course",
  );
});
