import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, writeFile, access } from "node:fs/promises";

export async function configureCourseProvider(env = process.env) {
  const configuredCache = env.COURSE_TERRAFORM_PROVIDER_CACHE;
  if (configuredCache) {
    assert.ok(path.isAbsolute(configuredCache), "Use an absolute provider cache directory");
  }
  const root = path.resolve(configuredCache || ".cache/course/providers").replaceAll("\\", "/");
  const config = path.resolve(".cache/course/providers.tfrc");
  const platform = process.platform === "win32" ? "windows_amd64" : "linux_amd64";
  const extension = process.platform === "win32" ? ".exe" : "";
  const binary = `${root}/registry.terraform.io/hashicorp/kubernetes/3.3.0/${platform}/terraform-provider-kubernetes_v3.3.0_x5${extension}`;
  const local = await access(binary).then(() => true, () => false);
  if (configuredCache) {
    assert.ok(local, "The deployment host must prepare the configured provider cache");
  }

  await mkdir(path.dirname(config), { recursive: true });
  // Terraform verifies the checked-in dependency lock hashes for either source.
  const method = local
    ? `filesystem_mirror { path = ${JSON.stringify(root)} include = ["registry.terraform.io/hashicorp/kubernetes"] }`
    : 'network_mirror { url = "https://terraform-mirror.yandexcloud.net/" include = ["registry.terraform.io/hashicorp/kubernetes"] }';
  await writeFile(config, `provider_installation {
  ${method}
  direct { exclude = ["registry.terraform.io/hashicorp/kubernetes"] }
}
`);
  process.env.TF_CLI_CONFIG_FILE = config;
  console.log("Course Terraform provider source: " + (
    local ? "verified local cache" : "Yandex Cloud mirror with dependency-lock verification"
  ));
  return config;
}
