import { test } from "node:test";
import assert from "node:assert/strict";
import { clusterProfile } from "./cluster-profile.mjs";
import { logCommand } from "./log-forwarder.mjs";

test("two-VM profile selects its own credentials while retaining the application contract", () => {
  const profile = clusterProfile({ COURSE_CLUSTER_PROFILE: "two-vm" });
  const development = clusterProfile({});
  assert.notEqual(profile.context, development.context);
  assert.notEqual(profile.kubeconfig, development.kubeconfig);
  assert.notEqual(profile.certificate, development.certificate);
  assert.equal(profile.namespace, development.namespace);
  assert.equal(profile.origin, development.origin);
  const command = logCommand("api", true, true, profile);
  assert.equal(command.args[command.args.indexOf("--context") + 1], profile.context);
  assert.equal(command.args[command.args.indexOf("--kubeconfig") + 1], profile.kubeconfig);
  assert.throws(() => clusterProfile({ COURSE_CLUSTER_PROFILE: "production" }));
});
