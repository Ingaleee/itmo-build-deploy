import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import test from "node:test";
import { configureCourseProvider } from "./terraform-provider.mjs";

test("a clean runner checkout uses the host provider cache outside its working directory", async () => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "itmo-build-deploy-provider-"));
  const previousDirectory = process.cwd();
  const previousConfig = process.env.TF_CLI_CONFIG_FILE;
  try {
    const checkout = path.join(temporaryRoot, "runner checkout");
    const mirror = path.join(temporaryRoot, "host cache");
    const platform = process.platform === "win32" ? "windows_amd64" : "linux_amd64";
    const extension = process.platform === "win32" ? ".exe" : "";
    const binary = path.join(
      mirror, "registry.terraform.io/hashicorp/kubernetes/3.3.0", platform,
      "terraform-provider-kubernetes_v3.3.0_x5" + extension,
    );
    await mkdir(checkout, { recursive: true });
    await mkdir(path.dirname(binary), { recursive: true });
    await writeFile(binary, "fixture - Terraform itself verifies actual provider checksums");
    process.chdir(checkout);

    const config = await configureCourseProvider({ COURSE_TERRAFORM_PROVIDER_CACHE: mirror });
    const content = await readFile(config, "utf8");

    assert.ok(content.includes(JSON.stringify(mirror.replaceAll("\\", "/"))));
    assert.match(content, /filesystem_mirror/);
    assert.doesNotMatch(content, /network_mirror/);
    assert.equal(process.env.TF_CLI_CONFIG_FILE, config);
    await assert.rejects(
      configureCourseProvider({ COURSE_TERRAFORM_PROVIDER_CACHE: path.join(temporaryRoot, "missing") }),
      /must prepare the configured provider cache/,
    );
    await assert.rejects(
      configureCourseProvider({ COURSE_TERRAFORM_PROVIDER_CACHE: "relative-cache" }),
      /absolute provider cache/,
    );
  } finally {
    process.chdir(previousDirectory);
    if (previousConfig === undefined) {
      delete process.env.TF_CLI_CONFIG_FILE;
    } else {
      process.env.TF_CLI_CONFIG_FILE = previousConfig;
    }
    assert.equal(path.dirname(temporaryRoot), path.resolve(os.tmpdir()));
    assert.ok(path.basename(temporaryRoot).startsWith("itmo-build-deploy-provider-"));
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});
