import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const packageInfo = JSON.parse(await readFile("package.json", "utf8"));
if (packageInfo.name !== "itmo-build-deploy") throw Error("Run from the coursework checkout");
const target = path.join(root, ".env.course");
try {
  await readFile(target);
  console.log("Existing course environment preserved");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  const secret = () => randomBytes(32).toString("hex");
  const values = {
    COMPOSE_PROJECT_NAME: (process.env.GITHUB_RUN_ID || process.env.CI_PIPELINE_ID)
      ? `itmo-build-deploy-ci-${process.env.GITHUB_RUN_ID || process.env.CI_PIPELINE_ID}`
      : "itmo-build-deploy-course",
    COURSE_VERSION: "0.1.0",
    COURSE_WEB_PORT: process.env.COURSE_WEB_PORT || "3400",
    COURSE_API_PORT: process.env.COURSE_API_PORT || "3401",
    COURSE_GATEWAY_PORT: process.env.COURSE_GATEWAY_PORT || "3402",
    COURSE_DATABASE_PASSWORD: secret(),
    SECRET_KEY_BASE: secret(),
    MESH_GATEWAY_SECRET: secret(),
    MESH_WEBHOOK_SECRET: secret(),
    MESH_METRICS_TOKEN: secret(),
    MESH_GRAFANA_ADMIN_PASSWORD: secret(),
    API_IMAGE: "itmo-build-deploy-api:0.1.0",
    WEB_IMAGE: "itmo-build-deploy-web:0.1.0",
    POSTGRES_IMAGE: "itmo-build-deploy-postgres:0.1.0",
  };
  await writeFile(
    target,
    Object.entries(values)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n") + "\n",
    { flag: "wx", mode: 0o600 },
  );
  console.log("Created .env.course with independent generated credentials");
}
await mkdir("docs/course/evidence", { recursive: true });
await mkdir(".cache/course", { recursive: true });
