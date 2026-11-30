// Real Solid Queue consumer against a disposable database, without VM or image builds.
import assert from "node:assert/strict";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { evidence, requireCourseRoot, run, waitFor } from "./common.mjs";
import { requireDockerMemory, requireWorkspaceDisk } from "./resource-guard.mjs";
await requireCourseRoot();
requireWorkspaceDisk(1);
requireDockerMemory(768);
const id = Date.now().toString();
const network = `itmo-build-deploy-queue-${id}`;
const db = `${network}-db`;
const worker = `${network}-worker`;
const cache = path.resolve(`.cache/course/queue-${id}`);
await mkdir(path.join(cache, "results"), { recursive: true });
const marker = randomBytes(16).toString("hex");
const password = randomBytes(32).toString("hex");
const environment = {
  ...process.env,
  POSTGRES_USER: "course_probe",
  POSTGRES_DB: "course_probe",
  POSTGRES_PASSWORD: password,
  RAILS_ENV: "production",
  RAILS_MAX_THREADS: "6",
  RAILS_LOG_TO_STDOUT: "1",
  MESH_PUBLIC_ORIGIN: "https://itmo-build-deploy.localhost:3443",
  DATABASE_URL: `postgresql://course_probe:${password}@${db}:5432/course_probe`,
  QUEUE_DATABASE_URL: `postgresql://course_probe:${password}@${db}:5432/course_probe`,
  OTEL_TRACES_EXPORTER: "none",
  BOOTSNAP_CACHE_DIR: "/tmp/bootsnap",
  SOLID_QUEUE_CONFIG: "/probe/queue.yml",
  SOLID_QUEUE_SUPERVISOR_MODE: "async",
  COURSE_QUEUE_MARKER: marker,
};
for (const name of [
  "SECRET_KEY_BASE",
  "MESH_METRICS_TOKEN",
  "MESH_GATEWAY_SECRET",
  "MESH_WEBHOOK_SECRET",
])
  environment[name] = randomBytes(64).toString("hex");
const secrets = [
  password,
  ...Object.values(environment).filter((v) => /^[a-f0-9]{128}$/.test(v || "")),
];
const docker = (args, allowFailure = false) =>
  run("docker", args, { env: environment, secrets, allowFailure, timeout: 180000 });
const ruby = `require "/app/config/environment"
require "solid_queue/configuration"
class CourseCompactProbeJob < ActiveJob::Base
  def perform(queue, marker)
    raise "Unexpected queue" unless %w[critical events default files].include?(queue)
    File.write("/results/#{queue}.txt", marker)
  end
end
if ARGV.first == "prepare"
  SolidQueue::Record.connection_pool.with_connection do |connection|
    ActiveRecord::Schema.define { load "/app/db/queue_schema.rb" }
  end
  %w[critical events default files].each do |queue|
    CourseCompactProbeJob.set(queue: queue, wait: 1.second).perform_later(queue, ENV.fetch("COURSE_QUEUE_MARKER"))
  end
else
  SolidQueue::Supervisor.start(config_file: ENV.fetch("SOLID_QUEUE_CONFIG"), mode: "async")
end
`;
await writeFile(path.join(cache, "probe.rb"), ruby);
await writeFile(path.join(cache, "queue.yml"), await readFile("apps/api/config/queue.course.yml"));
const envArgs = Object.keys(environment)
  .filter((key) => !Object.hasOwn(process.env, key) || environment[key] !== process.env[key])
  .flatMap((key) => ["--env", key]);
const api = process.env.COURSE_QUEUE_PROBE_IMAGE || "itmo-build-deploy-api:0.1.0";
assert.match(api, /^(?:[a-z0-9./:-]+\/)?itmo-build-deploy-api[:@]/);
const apiArgs = [
  "--network",
  network,
  "--memory",
  "384m",
  "--cpus",
  "1",
  ...envArgs,
  "--mount",
  `type=bind,source=${cache},target=/probe,readonly`,
  "--mount",
  `type=bind,source=${path.join(cache, "results")},target=/results`,
  "--entrypoint",
  "bundle",
  api,
  "exec",
  "ruby",
  "/probe/probe.rb",
];
let createdNetwork = false;
let dbCreated = false;
let workerCreated = false;
try {
  const apiImage = JSON.parse(docker(["image", "inspect", api]).stdout)[0];
  docker(["image", "inspect", "itmo-build-deploy-postgres:0.1.0"]);
  docker(["network", "create", "--internal", "--label", "itmo.course=build-deploy", network]);
  createdNetwork = true;
  docker([
    "run",
    "-d",
    "--name",
    db,
    "--network",
    network,
    "--memory",
    "192m",
    "--cpus",
    "1",
    "--tmpfs",
    "/var/lib/postgresql:rw,uid=70,gid=70,mode=0700,size=128m",
    "--env",
    "POSTGRES_USER",
    "--env",
    "POSTGRES_PASSWORD",
    "--env",
    "POSTGRES_DB",
    "itmo-build-deploy-postgres:0.1.0",
    "-c",
    "shared_buffers=16MB",
    "-c",
    "max_connections=20",
  ]);
  dbCreated = true;
  await waitFor(
    () => docker(["exec", db, "pg_isready", "-U", "course_probe", "-d", "course_probe"]),
    "Probe PostgreSQL readiness",
    30,
    1000,
  );
  const prepared = docker(["run", "--rm", ...apiArgs, "prepare"]);
  assert.match(prepared.stdout, /Enqueued CourseCompactProbeJob/);
  docker(["run", "-d", "--name", worker, ...apiArgs, "work"]);
  workerCreated = true;
  for (const queue of ["critical", "events", "default", "files"])
    await waitFor(
      async () =>
        assert.equal(await readFile(path.join(cache, "results", `${queue}.txt`), "utf8"), marker),
      `${queue} consumer result`,
      90,
      1000,
    );
  const state = JSON.parse(docker(["inspect", worker]).stdout)[0].State;
  assert.equal(state.Running, true);
  assert.equal(state.OOMKilled, false);
  const memory = docker([
    "stats",
    "--no-stream",
    "--format",
    "{{.MemUsage}}",
    worker,
  ]).stdout.trim();
  console.log("All four delayed jobs were dispatched and processed by the compact async worker");
  await evidence("compact-queue-acceptance", {
    environment:
      "Disposable PostgreSQL on an internal Docker network and actual Rails/Solid Queue runtime",
    image: api,
    image_id: apiImage.Id,
    image_revision: apiImage.Config.Labels?.["org.opencontainers.image.revision"] || null,
    worker_limit_mib: 384,
    postgres_limit_mib: 192,
    worker_memory_sample: memory,
    queues_processed: ["critical", "events", "default", "files"],
    delayed_jobs: true,
    consumer_file_marker_match: true,
    supervisor_mode: "async",
    worker_oom_killed: false,
    scope:
      "Scheduled-to-ready dispatch and real consumer results for all four queues under the compact profile. Recurring scheduler remains enabled. This is not the full application or two-node cluster memory acceptance.",
  });
} finally {
  // Every resource name was generated here; no local application volumes are attached.
  if (workerCreated) {
    docker(["stop", "-t", "20", worker], true);
    docker(["rm", "-f", worker], true);
  }
  if (dbCreated) {
    docker(["stop", "-t", "10", db], true);
    docker(["rm", "-f", db], true);
  }
  if (createdNetwork) docker(["network", "rm", network], true);
}
