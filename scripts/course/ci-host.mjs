// Keep this foreground course host running before git push. It supplies JIT
// runners and switches the same machine from image builds to the two-VM lab.
import assert from "node:assert/strict";
import path from "node:path";
import { spawn } from "node:child_process";
import { access, mkdir, open, readFile, unlink, writeFile } from "node:fs/promises";
import { requireCourseRoot, run, redact } from "./common.mjs";
import { requireWorkspaceDisk } from "./resource-guard.mjs";
import { validateCIEngine } from "./ci-engine.mjs";
import { selectCourseRun, nextCourseJob } from "./ci-host-policy.mjs";

await requireCourseRoot();
assert.equal(process.platform, "win32", "Start the local course host from Windows");
const revision = process.argv[2];
assert.match(revision || "", /^[a-f0-9]{40}$/, "Pass the source revision to await before git push");
assert.equal(run("git", ["rev-parse", "HEAD"]).stdout.trim(), revision);
requireWorkspaceDisk();

const repository = "/repos/Ingaleee/itmo-build-deploy";
const root = process.cwd();
const cache = path.resolve(".cache/course");
const lock = path.join(cache, "ci-host.lock");
const wsl = ["-d", "itmo-build-deploy-ci", "-u", "student", "--exec"];
const dockerEnvironment = [
  "DOCKER_CONFIG=/home/student/.config/itmo-build-deploy-docker",
  "DOCKER_HOST=unix:///run/user/1001/docker.sock",
];
const secrets = [];
let keepalive;
let linuxPrepared = false;
let deploymentPrepared = false;

await mkdir(cache, { recursive: true });
const owner = await open(lock, "wx", 0o600);
await owner.writeFile(JSON.stringify({ pid: process.pid, revision }));
await owner.close();

function execute(program, args, options = {}) {
  const result = run(program, args, { secrets, ...options });
  if (result.stdout.trim()) {
    console.log(redact(result.stdout.trim(), secrets));
  }
  return result;
}

const course = (script, args = [], options = {}) =>
  execute(process.execPath, ["scripts/course/" + script, ...args], options);

try {
  const pull = JSON.parse(await readFile(path.join(cache, "gitlab/registry-pull.json"), "utf8"));
  assert.deepEqual(pull.scopes, ["read_registry"]);
  assert.ok(Date.parse(pull.expires_at) > Date.now(), "Registry pull access has expired");
  secrets.push(pull.token);
  await access(path.join(cache, "runner-windows/run.cmd"));

  const credential = run("git", ["credential", "fill"], {
    input: "protocol=https\nhost=github.com\n\n",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
    timeout: 30000,
  });
  const fields = Object.fromEntries(
    credential.stdout
      .trim()
      .split(/\r?\n/)
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)];
      }),
  );
  const token = fields.password;
  assert.ok(token, "Existing GitHub credentials are required");
  secrets.push(token);

  async function api(method, endpoint, data) {
    const response = await fetch("https://api.github.com" + endpoint, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    assert.ok(response.ok, `GitHub ${method} ${endpoint}: HTTP ${response.status}`);
    return response.status === 204 ? null : response.json();
  }

  const project = await api("GET", repository);
  assert.equal(project.full_name, "Ingaleee/itmo-build-deploy");
  assert.equal(project.private, true);

  async function supplyRunner(phase) {
    const windows = phase === "deploy";
    const name = `itmo-build-deploy-${windows ? "deploy" : "jit"}-${Date.now()}`;
    const work = windows ? "_work" : "/home/student/actions-runner/_work";
    const jit = await api("POST", repository + "/actions/runners/generate-jitconfig", {
      name,
      runner_group_id: 1,
      labels: windows
        ? ["self-hosted", "Windows", "X64", "itmo-build-deploy-deploy"]
        : ["self-hosted", "linux", "x64", "itmo-build-deploy"],
      work_folder: work,
    });
    secrets.push(jit.encoded_jit_config);

    const directory = path.join(cache, windows ? "runner-windows" : "runner");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "jit"), jit.encoded_jit_config, { mode: 0o600 });
    await writeFile(
      path.join(directory, "metadata.json"),
      JSON.stringify({
        id: jit.runner.id,
        name,
        work,
      }),
    );

    console.log(`Supplying one ${phase} job for ${revision}`);
    if (windows) {
      execute("pwsh", ["-NoProfile", "-File", "scripts/course/start-deploy-runner.ps1"], {
        timeout: 95 * 60 * 1000,
        env: { ...process.env, COURSE_DEPLOY_ROOT: root, GODEBUG: "tlsmlkem=0" },
      });
    } else {
      course("start-wsl-runner.mjs", [], { timeout: 55 * 60 * 1000 });
    }
  }

  function prepareLinux() {
    course("two-vm-launcher.mjs", ["stop"], { timeout: 15 * 60 * 1000 });
    keepalive = spawn("wsl", [...wsl, "sleep", "14400"], { stdio: "ignore", windowsHide: true });
    keepalive.on("error", (error) =>
      console.error("Course WSL keepalive failed: " + error.message),
    );

    execute("wsl", [...wsl, "sh", "-s"], {
      input: `set -eu
test "$(hostname)" = itmo-build-deploy-ci
test ! -e /mnt/c
export XDG_RUNTIME_DIR=/run/user/1001
export DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1001/bus
sudo systemctl start user@1001.service
systemctl --user reset-failed docker 2>/dev/null || true
systemctl --user start docker
if pgrep -f '[R]unner.Listener|[g]itlab-runner run' >/dev/null; then
  echo 'A course runner is already active' >&2
  exit 1
fi
`,
      timeout: 120000,
    });
    const info = run("wsl", [
      ...wsl,
      "env",
      ...dockerEnvironment,
      "docker",
      "info",
      "--format",
      "{{json .}}",
    ]);
    validateCIEngine(JSON.parse(info.stdout));
    linuxPrepared = true;
  }

  function stopLinux() {
    execute("wsl", [...wsl, "sh", "-s"], {
      input: `set -eu
test "$(hostname)" = itmo-build-deploy-ci
export DOCKER_CONFIG=/home/student/.config/itmo-build-deploy-docker
export DOCKER_HOST=unix:///run/user/1001/docker.sock
if pgrep -f '[R]unner.Listener|[g]itlab-runner run' >/dev/null; then
  echo 'An active runner prevents the environment switch' >&2
  exit 1
fi
if docker info >/dev/null 2>&1; then
  test "$(docker info --format '{{.Name}}')" = itmo-build-deploy-ci
  docker info --format '{{json .SecurityOptions}}' | grep -q rootless
  builder=buildx_buildkit_itmo-build-deploy-ci0
  if [ "$(docker ps --filter "name=^/$builder$" --format '{{.Names}}')" = "$builder" ]; then
    docker stop "$builder"
  fi
fi
`,
    });
    execute("wsl", ["--terminate", "itmo-build-deploy-ci"]);
    linuxPrepared = false;
  }

  const deadline = Date.now() + 4 * 60 * 60 * 1000;
  let runId;
  let previousState;
  console.log(`Course host ready; awaiting the main push for ${revision}`);

  while (Date.now() < deadline) {
    const runs = await api(
      "GET",
      repository + "/actions/workflows/course.yml/runs?event=push&branch=main&per_page=20",
    );
    const pipeline = selectCourseRun(runs.workflow_runs, revision);

    if (pipeline) {
      assert.ok(
        !runId || runId === pipeline.id,
        "A newer run appeared for the same source; inspect it explicitly",
      );
      runId = pipeline.id;
      const jobs = (await api("GET", repository + `/actions/runs/${runId}/jobs?per_page=100`)).jobs;
      const state = JSON.stringify(
        jobs.map(({ name, status, conclusion }) => ({ name, status, conclusion })),
      );
      if (state !== previousState) {
        console.log(pipeline.html_url + " " + state);
        previousState = state;
      }

      if (pipeline.status === "completed") {
        assert.equal(pipeline.conclusion, "success", "The course pipeline did not succeed");
        assert.equal(jobs.find((job) => job.name === "kubernetes")?.conclusion, "success");
        await writeFile(
          path.join(cache, "ci-host-result.json"),
          JSON.stringify(
            {
              checked_at: new Date().toISOString(),
              revision,
              run_id: runId,
              url: pipeline.html_url,
              conclusion: pipeline.conclusion,
              automatic_environment_switch: true,
            },
            null,
            2,
          ) + "\n",
        );
        console.log(
          "Full build, deployment and acceptance completed; the two-VM environment remains running",
        );
        break;
      }

      const phase = nextCourseJob(jobs);
      if (phase === "build") {
        assert.ok(!deploymentPrepared, "Cannot return to builds during deployment");
        if (!linuxPrepared) {
          prepareLinux();
        }
        await supplyRunner(phase);
      } else if (phase === "deploy") {
        if (!deploymentPrepared) {
          const runningDistributions = run("wsl", ["--list", "--running", "--quiet"])
            .stdout.replaceAll("\0", "")
            .split(/\r?\n/)
            .map((name) => name.trim());
          if (linuxPrepared || runningDistributions.includes("itmo-build-deploy-ci")) {
            stopLinux();
          }
          course("two-vm-launcher.mjs", ["start"], { timeout: 15 * 60 * 1000 });
          course("two-vm-kubernetes.mjs", ["verify"], {
            timeout: 90 * 60 * 1000,
            env: { ...process.env, GODEBUG: "tlsmlkem=0" },
          });
          deploymentPrepared = true;
        }
        await supplyRunner(phase);
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 10000));
  }

  assert.ok(Date.now() < deadline, "Course host deadline elapsed; inspect the pending pipeline");
} finally {
  // Do not terminate a running job or a failed deployment during diagnostics.
  // A WSL keepalive remains visible in the parent's session if switching failed.
  keepalive?.unref();
  await unlink(lock);
}
