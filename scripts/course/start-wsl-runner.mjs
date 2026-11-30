import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { run } from "./common.mjs";
import { requireWorkspaceDisk } from "./resource-guard.mjs";
requireWorkspaceDisk();
const metadata = JSON.parse(await readFile(".cache/course/runner/metadata.json", "utf8"));
assert.match(metadata.name, /^itmo-build-deploy-jit-\d+$/);
const jit = (await readFile(".cache/course/runner/jit", "utf8")).trim();
assert.match(jit, /^[A-Za-z0-9+/=]+$/);
const base = ["-d", "itmo-build-deploy-ci", "-u", "student", "--exec"];
run(
  "wsl",
  [...base, "sh", "-c", "umask 077; cat > /home/student/actions-runner/itmo-build-deploy-jit"],
  {
    input: jit,
    secrets: [jit],
  },
);
const script = `set -eu
test "$(hostname)" = itmo-build-deploy-ci
test ! -e /mnt/c
cd /home/student/actions-runner
export DOCKER_CONFIG=/home/student/.config/itmo-build-deploy-docker
export DOCKER_HOST=unix:///run/user/$(id -u)/docker.sock
test "$(docker info --format '{{.Name}}')" = itmo-build-deploy-ci
docker info --format '{{json .SecurityOptions}}' | grep -q rootless
exec env DOCKER_HOST=unix:///run/user/$(id -u)/docker.sock COURSE_VM_LOCAL=1 COURSE_CI_ENVIRONMENT=wsl COURSE_CLUSTER_MEMORY_MIB=3072 COURSE_WEB_PORT=3450 COURSE_API_PORT=3451 COURSE_GATEWAY_PORT=3452 ./run.sh --jitconfig "$(cat itmo-build-deploy-jit)"
`;
// Keep the WSL client in the foreground until its single job finishes.
// Detached children may be reclaimed by their terminal/session owner;
// systemd services alone also do not keep a WSL distribution active.
console.log("Course JIT runner starting in separate WSL Ubuntu with its own Docker");
console.log(
  run("wsl", [...base, "sh", "-s"], {
    input: script,
    timeout: 55 * 60 * 1000,
    secrets: [jit],
  }).stdout,
);
