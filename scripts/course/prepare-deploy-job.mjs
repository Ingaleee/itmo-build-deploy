import assert from "node:assert/strict";
import path from "node:path";
import { readFile, appendFile, access } from "node:fs/promises";
import { requireCourseRoot } from "./common.mjs";
await requireCourseRoot();
assert.equal(process.platform, "win32", "The local two-VM deployment runner is Windows");
const root = path.resolve(process.env.COURSE_DEPLOY_ROOT || "");
assert.equal(
  JSON.parse(await readFile(path.join(root, "package.json"), "utf8")).name,
  "itmo-build-deploy",
);
const values = {
  COURSE_CLUSTER_PROFILE: "two-vm",
  COURSE_RUNTIME_DIR: path.join(root, ".cache/course/kubernetes-two-vm"),
  COURSE_KUBECONFIG: path.join(root, ".cache/course/kubernetes-two-vm/kubeconfig.local"),
  COURSE_TOOLS_DIR: path.join(root, ".cache/tools"),
  COURSE_TERRAFORM_PROVIDER_CACHE: path.join(root, ".cache/course/providers"),
  COURSE_REGISTRY_CREDENTIALS_FILE: path.join(root, ".cache/course/gitlab/registry-pull.json"),
};
await access(values.COURSE_KUBECONFIG);
await access(values.COURSE_REGISTRY_CREDENTIALS_FILE);
if (process.env.GITHUB_ENV)
  for (const [name, value] of Object.entries(values)) {
    assert.ok(!/[\r\n]/.test(value));
    await appendFile(process.env.GITHUB_ENV, `${name}=${value}\n`);
  }
else
  for (const [name, value] of Object.entries(values))
    assert.equal(process.env[name], value, `Set ${name} on the project-scoped deploy runner`);
console.log("Explicit tools and kubeconfig selected for the dedicated two-VM deployment");
