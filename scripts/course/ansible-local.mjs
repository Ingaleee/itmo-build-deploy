import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { requireCourseRoot, run, evidence } from "./common.mjs";
await requireCourseRoot();
const host = process.env.COURSE_VM_HOST || "127.0.0.1";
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
  "HostKeyAlias=[127.0.0.1]:3421",
  "-o",
  `UserKnownHostsFile=${known}`,
  "-i",
  key,
];
const target = `student@${host}`;
const destination = "/home/student/itmo-build-deploy-lab";
await mkdir(".cache/course/ansible-local", { recursive: true });
const remote = (script, allowFailure = false) =>
  run("ssh", [...options, "-p", "3421", target, "sh -s"], {
    input: "set -eu\n" + script,
    timeout: 1800000,
    allowFailure,
  });
const probe = remote("hostname; uname -r; cloud-init status; sudo -n true\n").stdout;
assert.match(probe, /itmo-build-deploy-vm1/);
assert.match(probe, /status: done/);
run("tar", [
  "-czf",
  ".cache/course/ansible-local/source.tgz",
  "infra/ansible/roles/docker_host",
  "infra/course/ansible",
]);
run(
  "scp",
  [
    ...options,
    "-P",
    "3421",
    ".cache/course/ansible-local/source.tgz",
    target + ":/home/student/itmo-build-deploy-ansible.tgz",
  ],
  { timeout: 300000 },
);
remote(`mkdir -p ${destination}; tar -xzf /home/student/itmo-build-deploy-ansible.tgz -C ${destination}
mkdir -p ${destination}/.cache
printf '[vms]\\nvm1 ansible_connection=local\\n' > ${destination}/.cache/inventory.ini
`);
const prefix = `cd ${destination}/infra/course/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export ANSIBLE_LOG_PATH=${destination}/.cache/ansible.log
`;
const play = "ansible-playbook -i ../../..//.cache/inventory.ini -c local -b";
const checks = [];
async function stage(name, command, { idempotent = false, negative = false } = {}) {
  console.log("START " + name + " on Ubuntu VM1 (local connection)");
  const result = remote(prefix + command + "\n", negative);
  const output = result.stdout + "\n" + result.stderr;
  await writeFile(`.cache/course/ansible-local/${name}.txt`, output);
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
  environment: "QEMU Ubuntu VM1; Ansible executed inside the guest with ansible_connection=local",
  checks,
  scope:
    "Docker role, idempotence, variables, conditions, loops, tags and expected invalid-input rejection.",
});
