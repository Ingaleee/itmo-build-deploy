import path from "node:path";
import { requireCourseRoot, run } from "./common.mjs";
await requireCourseRoot();
const args = process.argv.slice(2);
const program = args.shift() || "ansible-playbook";
if (!["ansible", "ansible-playbook", "sh"].includes(program))
  throw Error("Unsupported controller command");
const root = process.cwd();
const bootstrap =
  'umask 077; mkdir -p /keys; cp /source-keys/id_ed25519 /keys/id_ed25519; chmod 600 /keys/id_ed25519; exec "$@"';
const result = run(
  "docker",
  [
    "run",
    "--rm",
    "--name",
    `itmo-build-deploy-controller-${process.pid}`,
    "--network",
    "itmo-build-deploy-vms",
    "--memory",
    "384m",
    "--mount",
    `type=bind,source=${root},target=/course`,
    "--mount",
    `type=bind,source=${path.join(root, ".cache/course/vms")},target=/source-keys,readonly`,
    "-e",
    "ANSIBLE_CONFIG=/course/infra/course/ansible/ansible.cfg",
    "-e",
    `COURSE_REGISTRY_ADDRESS=${process.env.COURSE_REGISTRY_ADDRESS || ""}`,
    "-e",
    `COURSE_REGISTRY_PORT=${process.env.COURSE_REGISTRY_PORT || ""}`,
    "-w",
    "/course/infra/course/ansible",
    "--entrypoint",
    "sh",
    "itmo-build-deploy-vm:0.1.0",
    "-c",
    bootstrap,
    "course-controller",
    program,
    ...args,
  ],
  { timeout: 1800000, allowFailure: true, stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
