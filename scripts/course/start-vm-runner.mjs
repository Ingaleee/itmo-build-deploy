import { readFile } from "node:fs/promises";
import { guest, toGuest } from "./vm-access.mjs";
const metadata = JSON.parse(await readFile(".cache/course/runner/metadata.json", "utf8"));
if (!metadata.name.startsWith("itmo-build-deploy-jit-")) throw Error("Unexpected runner");
toGuest("vm1", ".cache/course/runner/jit", "/home/student/actions-runner/itmo-build-deploy-jit");
console.log(
  guest(
    "vm1",
    `chmod 600 /home/student/actions-runner/itmo-build-deploy-jit
cd /home/student/actions-runner
docker info --format '{{.Name}}'
nohup env COURSE_VM_LOCAL=1 COURSE_VM_NAME=vm1 COURSE_CLUSTER_MEMORY_MIB=3072 ./run.sh --jitconfig "$(cat itmo-build-deploy-jit)" > ${metadata.name}.log 2>&1 < /dev/null &
echo 'Course JIT runner started inside Ubuntu VM1'
`,
  ).stdout,
);
