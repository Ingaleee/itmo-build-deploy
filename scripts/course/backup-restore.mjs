import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { composeArgs, evidence, parseEnv, redact, requireCourseRoot, run } from "./common.mjs";
import { requireDockerMemory } from "./resource-guard.mjs";
await requireCourseRoot();
const env = parseEnv(await readFile(".env.course", "utf8"));
const secrets = Object.entries(env)
  .filter(([key]) => /PASSWORD|TOKEN|SECRET/.test(key))
  .map(([, value]) => value);
const course = (args) => run("docker", [...composeArgs, ...args], { secrets });
const config = JSON.parse(course(["config", "--format", "json"]).stdout);
assert.equal(config.name, "itmo-build-deploy-course");
assert.match(config.services.db.image, /^itmo-build-deploy-postgres:/);
assert.equal(
  course([
    "ps",
    "--status",
    "running",
    "-q",
    "api",
    "worker",
    "dispatcher",
    "gateway",
  ]).stdout.trim(),
  "",
  "Stop the own Compose writers before the consistency test",
);
const wasRunning = Boolean(course(["ps", "--status", "running", "-q", "db"]).stdout.trim());
if (!wasRunning) {
  requireDockerMemory(384);
  course(["up", "-d", "--wait", "db"]);
}
const container = course(["ps", "-q", "db"]).stdout.trim();
const info = JSON.parse(run("docker", ["inspect", container]).stdout)[0];
assert.equal(info.Config.Labels["com.docker.compose.project"], "itmo-build-deploy-course");
assert.equal(info.Config.Labels["com.docker.compose.service"], "db");
const sourceDB = "mesh_development";
const suffix = randomBytes(8).toString("hex");
const restoreDB = "itmo_restore_" + suffix;
const probe = "itmo_backup_" + suffix;
assert.match(restoreDB, /^itmo_restore_[a-f0-9]{16}$/);
assert.match(probe, /^itmo_backup_[a-f0-9]{16}$/);
const sql = (database, query) =>
  run(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-X",
      "-U",
      "mesh",
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
    ],
    { input: query + "\n", secrets },
  ).stdout.trim();
let createdProbe = false,
  createdRestore = false;
let result;
const folder = path.resolve(".cache/course/backups");
await mkdir(folder, { recursive: true });
const archive = path.join(folder, `mesh-${new Date().toISOString().replace(/[:.]/g, "-")}.dump`);
try {
  const schema = sql(
    sourceDB,
    "SELECT md5(string_agg(version, ',' ORDER BY version)) FROM schema_migrations;",
  );
  assert.match(schema, /^[a-f0-9]{32}$/, "An existing migrated application database is required");
  const sourceTables = sql(
    sourceDB,
    "SELECT string_agg(tablename, ',' ORDER BY tablename) FROM pg_tables WHERE schemaname='public';",
  );
  const sourceProjects = Number(sql(sourceDB, "SELECT count(*) FROM marketplace_projects;"));
  assert.ok(Number.isInteger(sourceProjects));
  sql(
    sourceDB,
    `BEGIN; CREATE TABLE ${probe} (value text PRIMARY KEY); INSERT INTO ${probe} VALUES ('${suffix}'); COMMIT;`,
  );
  createdProbe = true;
  const started = performance.now();
  const dump = spawnSync(
    "docker",
    [
      "exec",
      container,
      "pg_dump",
      "-U",
      "mesh",
      "-d",
      sourceDB,
      "--format=custom",
      "--no-owner",
      "--no-acl",
    ],
    { encoding: null, maxBuffer: 64 * 1024 * 1024, timeout: 180000 },
  );
  assert.equal(
    dump.status,
    0,
    redact(dump.stderr?.toString() || dump.error?.message || "Dump failed", secrets),
  );
  assert.equal(dump.stdout.subarray(0, 5).toString(), "PGDMP");
  await writeFile(archive, dump.stdout, { mode: 0o600 });
  const dumpSeconds = (performance.now() - started) / 1000;
  const sha256 = createHash("sha256")
    .update(await readFile(archive))
    .digest("hex");
  await writeFile(archive + ".sha256", sha256 + "\n", { mode: 0o600 });
  sql("postgres", `CREATE DATABASE ${restoreDB};`);
  createdRestore = true;
  const restoreStarted = performance.now();
  run(
    "docker",
    [
      "exec",
      "-i",
      container,
      "pg_restore",
      "-U",
      "mesh",
      "-d",
      restoreDB,
      "--no-owner",
      "--no-acl",
      "--exit-on-error",
    ],
    { input: await readFile(archive), secrets, timeout: 180000 },
  );
  const restoreSeconds = (performance.now() - restoreStarted) / 1000;
  assert.equal(sql(restoreDB, `SELECT value FROM ${probe};`), suffix);
  assert.equal(
    sql(restoreDB, "SELECT md5(string_agg(version, ',' ORDER BY version)) FROM schema_migrations;"),
    schema,
  );
  assert.equal(
    Number(sql(restoreDB, "SELECT count(*) FROM marketplace_projects;")),
    sourceProjects,
  );
  assert.equal(
    sql(
      restoreDB,
      `SELECT string_agg(tablename, ',' ORDER BY tablename) FROM pg_tables WHERE schemaname='public' AND tablename <> '${probe}';`,
    ),
    sourceTables,
  );
  result = {
    environment: "Own Docker Compose PostgreSQL; application writers stopped",
    project: config.name,
    source_database: sourceDB,
    restored_to_separate_database: true,
    archive_sha256: sha256,
    archive_bytes: dump.stdout.length,
    dump_seconds: Number(dumpSeconds.toFixed(3)),
    restore_seconds: Number(restoreSeconds.toFixed(3)),
    schema_migrations_match: true,
    public_tables_match: true,
    project_row_count_match: true,
    unique_probe_restored: true,
    backup_file_ignored: true,
    scope:
      "A full logical copy of the application database was restored into a new isolated database; migrations, table set, project count and a unique marker matched. The source database was not replaced. Queue, private-file volume, off-host retention, disk disaster recovery and a system-wide RTO/RPO are not established.",
  };
} finally {
  try {
    if (createdRestore) sql("postgres", `DROP DATABASE ${restoreDB} WITH (FORCE);`);
  } finally {
    try {
      if (createdProbe) sql(sourceDB, `DROP TABLE ${probe};`);
      assert.equal(
        sql("postgres", `SELECT count(*) FROM pg_database WHERE datname='${restoreDB}';`),
        "0",
      );
      assert.equal(
        sql(
          sourceDB,
          `SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename='${probe}';`,
        ),
        "0",
      );
    } finally {
      if (!wasRunning) course(["stop", "db"]);
    }
  }
}
await evidence("database-restore", {
  ...result,
  temporary_database_removed: true,
  source_probe_removed: true,
});
console.log(
  "PASS: application database backup restored into a separate database; schema, projects, marker and cleanup verified",
);
