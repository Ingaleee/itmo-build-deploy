import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { requireCourseRoot, run } from "./common.mjs";
import { requireWorkspaceDisk } from "./resource-guard.mjs";
await requireCourseRoot();
requireWorkspaceDisk();
assert.equal(process.platform, "win32", "Launch from the Windows coursework checkout");
const token = (await readFile(".cache/course/gitlab/runner-token", "utf8")).trim();
assert.match(token, /^glrt-[A-Za-z0-9_.-]+$/);
const uid = run("wsl", [
  "-d",
  "itmo-build-deploy-ci",
  "-u",
  "student",
  "--exec",
  "id",
  "-u",
]).stdout.trim();
assert.match(uid, /^\d+$/);
const socket = `unix:///run/user/${uid}/docker.sock`;
const config = `concurrent = 1
check_interval = 5
shutdown_timeout = 30
[[runners]]
  name = "itmo-build-deploy-course"
  url = "https://gitlab.com/"
  token = "${token}"
  executor = "shell"
  shell = "bash"
  limit = 1
  request_concurrency = 1
  builds_dir = "/home/student/gitlab-runner/builds"
  cache_dir = "/home/student/gitlab-runner/cache"
  environment = ["DOCKER_CONFIG=/home/student/.config/itmo-build-deploy-docker", "DOCKER_HOST=${socket}", "COURSE_VM_LOCAL=1", "COURSE_CI_ENVIRONMENT=wsl", "COURSE_WEB_PORT=3450", "COURSE_API_PORT=3451", "COURSE_GATEWAY_PORT=3452"]
`;
const script = `set -eu
test "$(hostname)" = itmo-build-deploy-ci
test ! -e /mnt/c
export DOCKER_CONFIG=/home/student/.config/itmo-build-deploy-docker
export DOCKER_HOST=${socket}
test "$(docker info --format '{{.Name}}')" = itmo-build-deploy-ci
docker info --format '{{json .SecurityOptions}}' | grep -q rootless
if pgrep -f '[R]unner.Listener' >/dev/null; then
  echo 'Finish the coursework GitHub runner before starting GitLab.' >&2
  exit 1
fi
umask 077
mkdir -p /home/student/gitlab-runner
cat > /home/student/gitlab-runner/config.toml <<'COURSE_CONFIG'
${config}COURSE_CONFIG
cd /home/student/gitlab-runner
# Keep config.toml private, but let non-root containers read checked-out sources.
umask 022
exec gitlab-runner run --config config.toml --working-directory /home/student/gitlab-runner
`;
console.log(
  "GitLab project runner starting in isolated Ubuntu; keep this process open until jobs finish.",
);
const result = run("wsl", ["-d", "itmo-build-deploy-ci", "-u", "student", "--exec", "sh", "-s"], {
  input: script,
  secrets: [token],
  timeout: 2 * 60 * 60 * 1000,
  allowFailure: true,
});
console.log(result.stdout.replaceAll(token, "[REDACTED]"));
console.error(result.stderr.replaceAll(token, "[REDACTED]"));
process.exitCode = result.status || 0;
