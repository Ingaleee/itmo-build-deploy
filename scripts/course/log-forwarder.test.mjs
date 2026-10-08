import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLogLine, lokiPayload, logCommand, forwardLogs } from "./log-forwarder.mjs";
const example = "2026-10-09T07:02:03.123456789Z request completed";
const command = (code) => ({ service: "api", program: process.execPath, args: ["-e", code] });

test("preserve nanosecond timestamps and redact credentials", () => {
  const record = parseLogLine(example + " Bearer private-value\r", "api");
  assert.equal(
    record.timestamp,
    (BigInt(Date.parse("2026-10-09T07:02:03Z")) * 1000000n + 123456789n).toString(),
  );
  assert.equal(record.line, "request completed Bearer [REDACTED]");
  assert.equal(
    parseLogLine("2026-10-09T07:02:03Z password=abcdefghijkl", "api", ["abcdefghijkl"]).line,
    "password=[REDACTED]",
  );
  assert.equal(parseLogLine("no timestamp", "api"), null);
});
test("sort timestamps within each service and reject another project", () => {
  const payload = lokiPayload([
    { service: "api", timestamp: "20", line: "later" },
    { service: "api", timestamp: "10", line: "first" },
  ]);
  assert.deepEqual(payload.streams[0].values, [
    ["10", "first"],
    ["20", "later"],
  ]);
  assert.throws(() => lokiPayload([], "mesh-showcase"));
});
test("Kubernetes selector includes every API replica in the isolated namespace", () => {
  const args = logCommand("api", true, true).args;
  assert.ok(args.includes("app=mesh,component=api"));
  assert.equal(args[args.indexOf("-n") + 1], "itmo-build-deploy-course");
  assert.ok(args.includes("--tail=-1"));
  assert.ok(!args.includes("--follow"));
});
test("forward a final line without newline and count only accepted records", async () => {
  const payloads = [];
  const result = await forwardLogs({
    commands: [command(`process.stdout.write(${JSON.stringify(example)})`)],
    url: "http://loki.test",
    send: async (_url, options) => {
      payloads.push(JSON.parse(options.body));
      return { status: 204 };
    },
  });
  assert.equal(result.accepted_records, 1);
  assert.equal(payloads[0].streams[0].values[0][1], "request completed");
});
test("a failed log command cannot produce successful collection evidence", async () => {
  await assert.rejects(
    forwardLogs({
      commands: [command("process.exit(7)")],
      url: "http://loki.test",
      send: async () => ({ status: 204 }),
    }),
    /log command failed/,
  );
});
test("Loki rejection and an empty source fail explicitly", async () => {
  await assert.rejects(
    forwardLogs({
      commands: [command(`console.log(${JSON.stringify(example)})`)],
      url: "http://loki.test",
      send: async () => ({ status: 500 }),
    }),
    /HTTP 500/,
  );
  await assert.rejects(
    forwardLogs({
      commands: [command("process.exit(0)")],
      url: "http://loki.test",
      send: async () => ({ status: 204 }),
    }),
    /No timestamped logs/,
  );
});
