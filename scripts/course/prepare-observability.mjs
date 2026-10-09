import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
const source = await readFile(".env.course", "utf8");
const values = Object.fromEntries(
  source
    .trim()
    .split(/\r?\n/)
    .map((row) => row.split(/=(.*)/s).slice(0, 2)),
);
if (!/^[a-f0-9]{64}$/.test(values.MESH_METRICS_TOKEN))
  throw Error("Generate independent course credentials first");
const directory = path.resolve(".cache/course/observability").replaceAll("\\", "/");
await mkdir(directory, { recursive: true });
await writeFile(
  path.join(directory, "prometheus.yml"),
  `global:
  scrape_interval: 5s
  evaluation_interval: 5s
rule_files: [/etc/prometheus/alerts.yml]
alerting:
  alertmanagers:
    - static_configs:
        - targets: ['alertmanager:9093']
scrape_configs:
  - job_name: course-api
    metrics_path: /internal/metrics
    authorization:
      type: Bearer
      credentials: ${values.MESH_METRICS_TOKEN}
    static_configs:
      - targets: ['api:3000']
  - job_name: prometheus
    static_configs:
      - targets: ['localhost:9090']
`,
  { mode: 0o600 },
);
const updated =
  source.replace(/^COURSE_OBSERVABILITY_DIR=.*\r?\n?/m, "").trimEnd() +
  `\nCOURSE_OBSERVABILITY_DIR=${directory}\n`;
await writeFile(".env.course", updated, { mode: 0o600 });
console.log("Generated private metrics configuration; credentials omitted.");
