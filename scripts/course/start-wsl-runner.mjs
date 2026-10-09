import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { run } from "./common.mjs";
const metadata = JSON.parse(await readFile(".cache/course/runner/metadata.json", "utf8"));
assert.ok(metadata.name.startsWith("itmo-build-deploy-jit-"));
const jit = (await readFile(".cache/course/runner/jit", "utf8")).trim();
assert.match(jit, /^[A-Za-z0-9+/=]+$/);
const base = ["-d", "itmo-build-deploy-ci", "-u", "student", "--"];
run("wsl", [...base, "sh", "-c", "umask 077; cat > /home/student/actions-runner/itmo-build-deploy-jit"], {
  input: jit,
  secrets: [jit],
});
console.log(run("wsl", [...base, "sh", "-s"], {
  input: `set -eu
test "$(hostname)" = itmo-build-deploy-ci
test ! -e /mnt/c
cd /home/student/actions-runner
test "$(docker info --format '{{.Name}}')" = itmo-build-deploy-ci
nohup env DOCKER_HOST=unix:///var/run/docker.sock COURSE_VM_LOCAL=1 COURSE_CI_ENVIRONMENT=wsl COURSE_CLUSTER_MEMORY_MIB=3072 COURSE_WEB_PORT=3450 COURSE_API_PORT=3451 COURSE_GATEWAY_PORT=3452 ./run.sh --jitconfig "$(cat itmo-build-deploy-jit)" > ${metadata.name}.log 2>&1 < /dev/null &
echo 'Course JIT runner started in the separate WSL Ubuntu with its own Docker'
`,
}).stdout);
