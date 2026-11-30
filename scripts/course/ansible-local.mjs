import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { requireCourseRoot, run, evidence } from "./common.mjs";
await requireCourseRoot();
if (process.argv.includes("--syntax-only")) {
  const checks = [];
  for (const playbook of ["docker.yml", "lessons.yml", "kubernetes-storage.yml"]) {
    run("ansible-playbook", ["-i", "localhost,", "-c", "local", "--syntax-check", playbook], {
      cwd: "infra/course/ansible",
    });
    checks.push({ playbook, status: "passed" });
  }
  await evidence("ansible-syntax", {
    environment: "CI syntax check; infrastructure is applied separately",
    checks,
    scope:
      "Playbook syntax only. Does not establish Docker installation, remote application or idempotence.",
  });
  process.exit(0);
}
const host = process.env.COURSE_VM_HOST || "127.0.0.1";
const local = process.env.COURSE_VM_LOCAL === "1";
const vm = process.env.COURSE_VM_NAME || "vm1";
assert.ok(["vm1", "vm2"].includes(vm));
const port = vm === "vm1" ? "3421" : "3422";
const key = path.resolve(process.env.COURSE_VM_KEY || ".cache/course/vms/id_ed25519");
const known = path.resolve(process.env.COURSE_VM_KNOWN_HOSTS || ".cache/course/vms/known_hosts");
const options = [
  "-o",
  "BatchMode=yes",
  "-o",
  "ConnectTimeout=60",
  "-o",
  "ServerAliveInterval=30",
  "-o",
  "StrictHostKeyChecking=yes",
  "-o",
  `UserKnownHostsFile="${known.replaceAll("\\", "/")}"`,
  "-i",
  key,
];
const target = `student@${host}`;
const destination = local ? process.cwd() : "/home/student/itmo-build-deploy-lab";
const captures = `.cache/course/ansible-local/${vm}`;
if (local) {
  assert.equal(process.platform, "linux");
  assert.match(destination, /^\/[a-zA-Z0-9_/.\-]+$/);
}
await mkdir(captures, { recursive: true });
const remote = (script, allowFailure = false) =>
  run(local ? "sh" : "ssh", local ? ["-s"] : [...options, "-p", port, target, "sh -s"], {
    input: "set -eu\n" + script,
    timeout: 1800000,
    allowFailure,
  });
const wsl = local && process.env.COURSE_CI_ENVIRONMENT === "wsl";
const probe = remote(
  wsl
    ? "hostname; uname -r; test ! -e /mnt/c; sudo -n true\n"
    : "hostname; uname -r; cloud-init status; sudo -n true\n",
).stdout;
assert.ok(probe.includes(wsl ? "itmo-build-deploy-ci" : "itmo-build-deploy-" + vm));
if (!wsl) assert.match(probe, /status: done/);
console.log("Preparing local Ansible on " + vm);
remote(
  "if ! command -v ansible-playbook >/dev/null; then sudo -n apt-get update -qq; sudo -n apt-get install -y --no-install-recommends ansible-core python3-venv; fi\n",
);
if (!local) {
  run("tar", [
    "-czf",
    `${captures}/source.tgz`,
    "infra/ansible/roles/docker_host",
    "infra/course/ansible",
  ]);
  run(
    "scp",
    [
      ...options,
      "-P",
      port,
      `${captures}/source.tgz`,
      target + ":/home/student/itmo-build-deploy-ansible.tgz",
    ],
    { timeout: 300000 },
  );
  remote(`mkdir -p ${destination}; tar -xzf /home/student/itmo-build-deploy-ansible.tgz -C ${destination}
`);
}
remote(`mkdir -p ${destination}/.cache
printf '[vms]\\n${vm} ansible_connection=local\\n' > ${destination}/.cache/inventory.ini
`);
const prefix = `cd ${destination}/infra/course/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export ANSIBLE_LOG_PATH=${destination}/.cache/ansible.log
`;
const play = "ansible-playbook -i ../../..//.cache/inventory.ini -c local -b";
const checks = [];
async function stage(name, command, { idempotent = false, negative = false } = {}) {
  console.log("START " + name + " on Ubuntu " + vm + " (local connection)");
  const result = remote(prefix + command + "\n", negative);
  const output = result.stdout + "\n" + result.stderr;
  await writeFile(`${captures}/${name}.txt`, output);
  if (negative) {
    assert.notEqual(result.status, 0);
    assert.match(output, /mode_code must be an octal string/);
  } else {
    assert.equal(result.status, 0);
    assert.match(output, /failed=0/);
    if (idempotent) assert.match(output, /changed=0.*failed=0/);
  }
  checks.push({ name, status: "passed", local_connection: true });
  console.log("PASS " + name);
}
await stage("docker-first", `${play} docker.yml`);
await stage("docker-second", `${play} docker.yml`, { idempotent: true });
if (process.argv.includes("--docker-only")) {
  await evidence("ansible-" + vm, {
    environment: "Ubuntu " + vm,
    checks,
    scope: "Docker role executed locally twice; second application changed=0.",
  });
  process.exit(0);
}
await stage("lessons-first", `${play} lessons.yml`);
await stage("lessons-second", `${play} lessons.yml`, { idempotent: true });
for (const [name, args] of [
  ["tags-loops", "--tags loops"],
  ["skip-loops", "--skip-tags loops"],
  ["tags-none", "--tags nonexistent"],
  ["extra-vars", "--tags vars -e lesson_message=extra-vars-wins"],
  [
    "mode-permissions",
    "-e 'mode_code=0640 lesson_root=/home/student/itmo-build-deploy-mode-probe'",
  ],
])
  await stage(name, `${play} lessons.yml ${args}`);
assert.match(
  remote("head -1 /home/student/itmo-build-deploy-lessons/info.txt\n").stdout,
  /extra-vars-wins/,
);
await stage("invalid-parameter", `${play} lessons.yml -e mode_code=invalid`, { negative: true });
await evidence("ansible-local", {
  environment: wsl
    ? "Separate WSL Ubuntu CI; Ansible executed with ansible_connection=local"
    : "QEMU Ubuntu VM1; Ansible executed inside the guest with ansible_connection=local",
  checks,
  scope:
    "Docker role, idempotence, variables, conditions, loops, tags and expected invalid-input rejection.",
});
