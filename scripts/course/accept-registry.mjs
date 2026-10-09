import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { guest, toGuest } from "./vm-access.mjs";
import { requireCourseRoot, evidence } from "./common.mjs";
await requireCourseRoot();
const password = (await readFile(".cache/course/registry/password", "utf8")).trim();
const token = (await readFile(".cache/course/gitverse-token", "utf8")).trim();
const secrets = [password, token];
for (const vm of ["vm1", "vm2"]) {
  toGuest(
    vm,
    ".cache/course/registry/password",
    "/home/student/itmo-build-deploy-registry-password",
  );
  guest(vm, "chmod 600 /home/student/itmo-build-deploy-registry-password\n", { secrets });
}
toGuest("vm1", ".cache/course/probe.tar", "/home/student/itmo-build-deploy-probe.tar");
toGuest("vm1", ".cache/course/gitverse-token", "/home/student/itmo-build-deploy-gitverse-token");
const local = "registry.itmo.test:35443/itmo-build-deploy-probe:0.1.0";
const verse = "gitverse.ru/ingale/itmo-build-deploy-probe:0.1.0";
console.log("Publish the small multi-stage image from Ubuntu VM1 to both registries");
const publish = guest(
  "vm1",
  `chmod 600 /home/student/itmo-build-deploy-gitverse-token
sudo docker load -i /home/student/itmo-build-deploy-probe.tar
sudo docker login registry.itmo.test:35443 -u student --password-stdin < /home/student/itmo-build-deploy-registry-password
sudo docker tag itmo-build-deploy-probe:0.1.0 ${local}
sudo docker push ${local}
sudo docker login gitverse.ru -u Ingale --password-stdin < /home/student/itmo-build-deploy-gitverse-token
sudo docker tag itmo-build-deploy-probe:0.1.0 ${verse}
sudo docker push ${verse}
`,
  { secrets },
);
assert.match(publish.stdout + publish.stderr, /digest: sha256:[a-f0-9]{64}/);
const results = [];
for (const ref of [local, verse]) {
  console.log("Pull and execute " + ref + " with the independent Docker daemon on Ubuntu VM2");
  const pull = guest(
    "vm2",
    `sudo docker login registry.itmo.test:35443 -u student --password-stdin < /home/student/itmo-build-deploy-registry-password
sudo docker pull ${ref}
sudo docker run --rm ${ref}
sudo docker image inspect ${ref} --format '{{json .RepoDigests}}'
`,
    { secrets },
  ).stdout;
  assert.match(pull, /Docker multi-stage and Registry probe OK/);
  const digests = JSON.parse(pull.trim().split("\n").at(-1));
  const expected = JSON.parse(
    guest("vm1", `sudo docker image inspect ${ref} --format '{{json .RepoDigests}}'\n`, { secrets })
      .stdout,
  );
  const matching = digests.find((d) => expected.includes(d));
  assert.ok(matching, "Digest differs between Docker daemons");
  results.push({
    registry: ref.split("/")[0],
    image: ref,
    digest: matching,
    source_vm: "vm1",
    destination_vm: "vm2",
    executed: true,
  });
}
guest(
  "vm1",
  "sudo docker logout gitverse.ru; rm /home/student/itmo-build-deploy-gitverse-token\n",
  { secrets },
);
await evidence("registry", {
  environment: "Two separate Ubuntu QEMU guests with independent Docker daemons",
  checks: results,
  scope:
    "Own Registry uses verified TLS and authentication; GitVerse publication originates on VM1; VM2 pulls and executes both artifacts.",
});
console.log("TLS Registry and GitVerse cross-VM push/pull/run passed");
