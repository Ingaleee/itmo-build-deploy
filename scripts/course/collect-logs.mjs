import { readFile } from "node:fs/promises";
import { requireCourseRoot, parseEnv, project, services, evidence } from "./common.mjs";
import { logCommand, forwardLogs } from "./log-forwarder.mjs";

await requireCourseRoot();
const kubernetes = process.argv.includes("--kubernetes");
const once = process.argv.includes("--once");
const env = kubernetes
  ? { COMPOSE_PROJECT_NAME: project }
  : parseEnv(await readFile(".env.course", "utf8"));
const commands = services
  .filter((service) => !(kubernetes && service === "edge"))
  .map((service) => logCommand(service, kubernetes, once));
const result = await forwardLogs({
  commands,
  url: process.env.COURSE_LOKI_URL || "http://127.0.0.1:34094",
  projectName: env.COMPOSE_PROJECT_NAME,
  secrets: Object.values(env),
});
await evidence(kubernetes ? "kubernetes-logs" : "compose-logs", {
  environment: kubernetes ? "Isolated coursework namespace" : "Isolated coursework Compose",
  ...result,
  scope:
    "Timestamped stdout/stderr records accepted by Loki. LogQL and alert verification are separate checks.",
});
console.log(`Loki accepted ${result.accepted_records} coursework log records.`);
