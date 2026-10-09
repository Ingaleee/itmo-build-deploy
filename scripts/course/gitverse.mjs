import { readFile, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
const config = path.resolve(".cache/course/gitverse-docker");
await mkdir(config, { recursive: true });
const token = (await readFile(".cache/course/gitverse-token", "utf8")).trim();
function docker(args, input) {
  const result = spawnSync("docker", ["--config", config, ...args], {
    input,
    encoding: "utf8",
    timeout: 600000,
    maxBuffer: 2 ** 20,
  });
  if (result.status !== 0)
    throw Error((result.stderr || "Docker failed").replaceAll(token, "[REDACTED]"));
  if (result.stdout) console.log(result.stdout.replaceAll(token, "[REDACTED]"));
}
docker(["login", "gitverse.ru", "--username", "Ingale", "--password-stdin"], token + "\n");
if (process.argv.includes("--push")) {
  for (const component of ["api", "web"]) {
    const source = `itmo-build-deploy-${component}:0.1.0`;
    const target = `gitverse.ru/ingale/itmo-build-deploy-${component}:0.1.0`;
    docker(["tag", source, target]);
    docker(["push", target]);
  }
}
