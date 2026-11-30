import { test } from "node:test";
import assert from "node:assert/strict";
import { requireNodeSamples, clusterMetricObjects } from "./cluster-metrics.mjs";
const names = ["itmo-build-deploy-vm1", "itmo-build-deploy-vm2"];
test("one exporter or a non-finite disk sample cannot satisfy two-node monitoring", () => {
  const rows = names.map((node) => ({ metric: { node }, value: [0, "1024"] }));
  requireNodeSamples(rows, names, "disk");
  assert.throws(() => requireNodeSamples(rows.slice(0, 1), names, "disk"), /missing node/);
  assert.throws(
    () => requireNodeSamples([{ ...rows[0], value: [0, "NaN"] }, rows[1]], names, "disk"),
    /non-finite/,
  );
  assert.throws(
    () =>
      requireNodeSamples(
        rows.map((r) => ({ ...r, metric: { instance: r.metric.node } })),
        names,
        "disk",
      ),
    /missing node/,
  );
});
test("cluster status exporter has read access to the course workload, not Secrets", () => {
  const roles = clusterMetricObjects("itmo-build-deploy-course").filter((o) => o.rules);
  for (const role of roles)
    for (const rule of role.rules) {
      assert.ok(!rule.resources.includes("secrets"));
      assert.ok(rule.verbs.every((v) => ["get", "list", "watch"].includes(v)));
    }
});
