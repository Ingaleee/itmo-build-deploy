import { writeFile } from "node:fs/promises";
import { guest } from "./vm-access.mjs";
import { evidence } from "./common.mjs";
if (process.argv.includes("--prepare")) {
  const result = guest(
    "vm1",
    `umask 077
mkdir -p /home/student/.ssh
if [ ! -f /home/student/.ssh/itmo-build-deploy-github ]; then ssh-keygen -q -t ed25519 -N '' -C itmo-build-deploy-vm1-readonly -f /home/student/.ssh/itmo-build-deploy-github; fi
cat /home/student/.ssh/itmo-build-deploy-github.pub
`,
  ).stdout.trim();
  if (!result.startsWith("ssh-ed25519 ")) throw Error("Invalid public key");
  await writeFile(".cache/course/vms/github-deploy-key.pub", result + "\n");
  console.log("VM1 repository-only public deploy key saved; private key remains inside VM1.");
} else {
  const response = await fetch("https://api.github.com/meta");
  if (!response.ok) throw Error("GitHub host-key metadata unavailable");
  const keys = (await response.json()).ssh_keys;
  if (!keys?.length) throw Error("GitHub host keys missing");
  const known = keys.map((key) => "github.com " + key).join("\n");
  const result = guest(
    "vm1",
    `umask 077
cat > /home/student/.ssh/itmo-build-deploy-github-known-hosts <<'COURSE_HOST_KEYS'
${known}
COURSE_HOST_KEYS
export GIT_SSH_COMMAND='ssh -i /home/student/.ssh/itmo-build-deploy-github -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/home/student/.ssh/itmo-build-deploy-github-known-hosts'
if [ ! -d /home/student/itmo-build-deploy-git/.git ]; then git clone git@github.com:Ingaleee/itmo-build-deploy.git /home/student/itmo-build-deploy-git; fi
cd /home/student/itmo-build-deploy-git
git remote get-url origin
git fetch origin develop
git checkout develop
git pull --ff-only origin develop
git rev-parse HEAD
git status --porcelain
`,
  ).stdout;
  await evidence("vm-git", {
    environment: "Ubuntu VM1",
    repository: "git@github.com:Ingaleee/itmo-build-deploy.git",
    clone_confirmed: result.includes("git@github.com:Ingaleee/itmo-build-deploy.git"),
    authentication:
      "Repository-scoped read-only deploy key; GitHub server keys retrieved over authenticated HTTPS",
    scope: "Actual clone/fetch/checkout on the guest; private deploy key never exported.",
  });
  console.log(result);
}
