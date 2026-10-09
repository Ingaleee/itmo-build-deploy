import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const project = "itmo-build-deploy-course";
export const composeArgs = [
  "compose",
  "--env-file",
  ".env.course",
  "-f",
  "infra/course/compose.yaml",
];
export const services = ["api", "web", "worker", "dispatcher", "gateway", "edge", "db"];

export async function requireCourseRoot() {
  const info = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(info.name, "itmo-build-deploy", "Run from the coursework repository root");
}

export function parseEnv(source) {
  const values = {};
  for (const row of source.split(/\r?\n/)) {
    if (!row.trim() || row.trimStart().startsWith("#")) continue;
    const match = row.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
    assert.ok(match, "Unsupported course environment row");
    assert.ok(!Object.hasOwn(values, match[1]), "Duplicate course environment key");
    values[match[1]] = match[2];
  }
  return values;
}

export function redact(text, secrets = []) {
  for (const secret of secrets.filter((value) => typeof value === "string" && value.length >= 8)) {
    text = text.replaceAll(secret, "[REDACTED]");
  }
  return text
    .replace(/(Bearer\s+)[^\s"']+/gi, "$1[REDACTED]")
    .replace(/(postgres(?:ql)?:\/\/[^:\s/]+:)[^@\s]+@/gi, "$1[REDACTED]@");
}

export function run(program, args, options = {}) {
  const { secrets = [], allowFailure = false, ...spawnOptions } = options;
  const result = spawnSync(program, args, {
    encoding: "utf8",
    timeout: 360000,
    maxBuffer: 2 ** 23,
    ...spawnOptions,
  });
  if (result.error || (!allowFailure && result.status !== 0)) {
    throw Error(
      redact(
        `${program} failed: ${result.error?.message || (result.stderr || result.stdout).slice(-2500)}`,
        secrets,
      ),
    );
  }
  return result;
}

export function sourceInfo() {
  return {
    revision: run("git", ["rev-parse", "HEAD"]).stdout.trim(),
    worktree_dirty: Boolean(run("git", ["status", "--porcelain"]).stdout.trim()),
    platform: process.platform,
    node: process.version,
  };
}

export async function evidence(name, data) {
  assert.match(name, /^[a-z][a-z0-9-]+$/);
  await mkdir("docs/course/evidence", { recursive: true });
  await writeFile(
    path.join("docs/course/evidence", name + ".json"),
    JSON.stringify(
      {
        checked_at: new Date().toISOString(),
        ...sourceInfo(),
        ...data,
      },
      null,
      2,
    ) + "\n",
  );
}

export async function waitFor(check, description, attempts = 45, delay = 1000) {
  let failure;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await check();
    } catch (error) {
      failure = error;
    }
    if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw Error(`${description}: ${failure?.message || "timed out"}`);
}
