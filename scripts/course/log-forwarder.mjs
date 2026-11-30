import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { project, redact } from "./common.mjs";
import { clusterProfile, courseTool } from "./cluster-profile.mjs";

export function parseLogLine(line, service, secrets = []) {
  const match = line
    .replace(/\r$/, "")
    .match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z\s+(.*)$/);
  if (!match) return null;
  const seconds = Date.parse(match[1] + "Z");
  if (!Number.isFinite(seconds)) return null;
  const timestamp = (
    BigInt(seconds) * 1000000n +
    BigInt((match[2] || "").padEnd(9, "0"))
  ).toString();
  return { service, timestamp, line: redact(match[3], secrets).slice(0, 65536) };
}

export function lokiPayload(records, projectName = project) {
  assert.match(projectName, /^itmo-build-deploy-(?:course|ci-\d+)$/);
  return {
    streams: [...new Set(records.map((r) => r.service))].map((service) => ({
      stream: { project: projectName, service },
      values: records
        .filter((r) => r.service === service)
        .sort((a, b) =>
          BigInt(a.timestamp) < BigInt(b.timestamp)
            ? -1
            : BigInt(a.timestamp) > BigInt(b.timestamp)
              ? 1
              : 0,
        )
        .map((r) => [r.timestamp, r.line]),
    })),
  };
}

export function logCommand(service, kubernetes, once, profile = clusterProfile()) {
  const kubectl = courseTool("kubectl");
  const selector = service === "db" ? "component=db" : `app=mesh,component=${service}`;
  const args = kubernetes
    ? [
        "--kubeconfig",
        profile.kubeconfig,
        "--context",
        profile.context,
        "-n",
        project,
        "logs",
        "--timestamps",
        "--since=5m",
        "--tail=-1",
        "--all-containers=true",
        "--prefix=false",
        "--max-log-requests=8",
        "-l",
        selector,
      ]
    : [
        "compose",
        "--env-file",
        ".env.course",
        "-f",
        "infra/course/compose.yaml",
        "logs",
        "--timestamps",
        "--no-log-prefix",
        "--since",
        "5m",
      ];
  if (!once) args.push("--follow");
  if (!kubernetes) args.push(service);
  return { service, program: kubernetes ? kubectl : "docker", args };
}

export async function forwardLogs({
  commands,
  url,
  projectName = project,
  secrets = [],
  send = fetch,
  interval = 1000,
}) {
  const children = [];
  let queue = [],
    failure,
    pushing = false,
    stopping = false,
    accepted = 0,
    skipped = 0;
  const stop = () => {
    stopping = true;
    for (const child of children) child.kill();
  };
  const fail = (error) => {
    failure ||= error;
    stop();
  };
  async function flush() {
    if (failure || pushing || !queue.length) return;
    pushing = true;
    const records = queue.splice(0, 200);
    try {
      const response = await send(url + "/loki/api/v1/push", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(lokiPayload(records, projectName)),
        signal: AbortSignal.timeout(10000),
      });
      if (response.status !== 204) throw Error("Loki rejected logs: HTTP " + response.status);
      accepted += records.length;
    } catch (error) {
      fail(error);
    } finally {
      pushing = false;
    }
  }
  const completions = commands.map(({ service, program, args }) => {
    const child = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"] });
    children.push(child);
    child.stdout.setEncoding("utf8");
    let buffer = "",
      stderr = "";
    function enqueue(line) {
      const record = parseLogLine(line, service, secrets);
      if (record) queue.push(record);
      else skipped++;
      if (queue.length > 1000)
        fail(Error("Log queue limit exceeded; no successful collection evidence will be written"));
    }
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) enqueue(line);
      if (buffer.length > 131072) fail(Error("Unbounded unterminated log record"));
    });
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-2000);
    });
    child.on("error", fail);
    return new Promise((resolve) =>
      child.on("close", (code, signal) => {
        if (buffer) enqueue(buffer);
        if (code !== 0 && !(stopping && signal))
          fail(Error(redact(`${service} log command failed: ${stderr || code}`, secrets)));
        resolve();
      }),
    );
  });
  const timer = setInterval(flush, interval);
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    await Promise.all(completions);
    clearInterval(timer);
    while (pushing) await new Promise((resolve) => setTimeout(resolve, 10));
    while (queue.length && !failure) await flush();
    if (failure) throw failure;
    assert.ok(accepted > 0, "No timestamped logs were accepted by Loki");
    return {
      accepted_records: accepted,
      skipped_records: skipped,
      services: commands.map((c) => c.service),
    };
  } finally {
    clearInterval(timer);
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}
