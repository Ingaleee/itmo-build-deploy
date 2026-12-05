import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { requireCourseRoot } from "./common.mjs";

await requireCourseRoot();
const handbook = JSON.parse(await readFile("docs/engineering/handbook.json", "utf8"));
const bytes = await readFile("docs/engineering/release-evidence.json");
const archive = JSON.parse(bytes);
assert.equal(handbook.version, archive.release.replace(/^v/, ""));
assert.match(archive.revision, /^[a-f0-9]{40}$/);
assert.equal(archive.github.status, "success");
assert.equal(archive.gitlab.status, "success");
assert.equal(
  new Set(handbook.sections.map((section) => section.id)).size,
  handbook.sections.length,
);
const release = {
  version: handbook.version,
  revision: archive.revision,
  captured_at: archive.captured_at,
  github: archive.github.url,
  gitlab: archive.gitlab.url,
  url: `https://github.com/Ingaleee/itmo-build-deploy/releases/tag/${archive.release}`,
  protocols: Object.keys(archive.evidence).length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
};
const github = `docs/course/evidence/ci/github/${new URL(release.github).pathname.split("/").at(-1)}`;
const gitlab = `docs/course/evidence/ci/gitlab/${new URL(release.gitlab).pathname.split("/").at(-1)}`;
const records = [
  [
    "kubernetes-two-vm",
    "Две независимые Ubuntu ВМ",
    "cluster",
    "KVM, отдельные machine/boot ID, два Ready узла, межузловой HTTP, Service DNS и NodePort",
    "docs/course/evidence/kubernetes-two-vm.json",
  ],
  [
    "terraform-two-vm",
    "Terraform: apply и повторный plan",
    "cluster",
    "Сеть и QEMU launchers применены; повторный plan без изменений, диски сохраняются отдельно",
    "docs/course/evidence/terraform-two-vm.json",
  ],
  [
    "kubernetes-two-vm-deployment",
    "Поставка образов по digest",
    "cluster",
    "Миграции и Helm-поставка API, frontend и фоновых процессов",
    `${github}/deploy/kubernetes-two-vm-deployment.json`,
  ],
  [
    "kubernetes-two-vm-application",
    "Обновление и сохранность данных",
    "cluster",
    "HTTPS, CSRF, проект и файл из 0.2.1; две API-реплики после замены пода",
    `${github}/deploy/kubernetes-two-vm-application.json`,
  ],
  [
    "kubernetes-two-vm-observability",
    "Состав наблюдаемости",
    "cluster",
    "Prometheus, Grafana, Loki, Alertmanager, node-exporter и kube-state-metrics",
    `${github}/deploy/kubernetes-two-vm-observability.json`,
  ],
  [
    "kubernetes-two-vm-observability-acceptance",
    "Метрики, алерт и восстановление",
    "cluster",
    "CPU, RAM и диск обеих ВМ; 9 панелей, Loki marker, firing/active и восстановленный API",
    `${github}/deploy/kubernetes-two-vm-observability-acceptance.json`,
  ],
  [
    "backend",
    "Backend: RSpec и RuboCop",
    "application",
    "129 примеров без ошибок; 237 Ruby-файлов без замечаний",
    `${gitlab}/backend/backend.json`,
  ],
  [
    "compose-volume",
    "Данные после пересоздания PostgreSQL",
    "application",
    "Пересоздание контейнера БД и чтение той же контрольной записи",
    `${github}/images/compose-volume.json`,
  ],
  [
    "compose",
    "Интеграционный запуск Compose",
    "application",
    "Runtime-образы, главная страница, readiness и session endpoint",
    `${github}/images/compose.json`,
  ],
  [
    "ui-assets",
    "HTTPS и файлы интерфейса",
    "application",
    "MESH 0.2.3 и все 14 JS/CSS/font-файлов: HTTP 200, непустые байты и SHA-256",
    "docs/course/evidence/kubernetes-two-vm-ui-assets.json",
  ],
  [
    "edge-headers",
    "Маршрутизация и Host policy",
    "application",
    "Канонический Host: 200; X-Forwarded-Host переопределён; посторонний Host: 403",
    "docs/course/evidence/kubernetes-edge-headers.json",
  ],
  [
    "github-images",
    "GitHub: происхождение образов",
    "delivery",
    "Независимое read-only чтение манифестов, config SHA, OCI revision и linux/amd64",
    `docs/course/evidence/published-github-images-${release.revision.slice(0, 8)}.json`,
  ],
  [
    "gitlab-images",
    "GitLab: происхождение образов",
    "delivery",
    "Отдельный Registry prefix того же исходного кода, сверка digest и revision",
    `docs/course/evidence/published-gitlab-images-${release.revision.slice(0, 8)}.json`,
  ],
  [
    "ansible-syntax",
    "Ansible в текущем CI",
    "delivery",
    "Проверки Ansible в отдельной Ubuntu CI",
    `${gitlab}/ansible/ansible-syntax.json`,
  ],
  [
    "kubernetes-logs",
    "Доставка журналов",
    "reliability",
    "Журналы постоянного namespace и результаты доставки в Loki",
    `${github}/deploy/kubernetes-logs.json`,
  ],
];
const evidence = records.map(([id, title, group, summary, original]) => {
  const data = archive.evidence[original];
  assert.ok(data, `Missing accepted protocol: ${original}`);
  assert.equal(data.revision, release.revision);
  return {
    id,
    title,
    group,
    summary,
    data,
    original,
    path: "release-evidence.json",
    historical: false,
  };
});
for (const [provider, title] of [
  ["github", "GitHub Actions: полный цикл"],
  ["gitlab", "GitLab CI: проверка и публикация"],
]) {
  evidence.push({
    id: provider,
    title,
    group: "delivery",
    summary:
      provider === "github"
        ? "Push-run: проверки, сборка, две ВМ, поставка приложения и наблюдаемость"
        : "Проверка того же коммита, backend, Ansible, Registry и Compose",
    data: { ...archive[provider], revision: release.revision, checked_at: release.captured_at },
    path: "release-evidence.json",
    historical: false,
  });
}
for (const [id, title, group, summary] of [
  [
    "compact-queue-acceptance",
    "Обработка четырёх очередей",
    "delivery",
    "Отложенные задания прошли dispatcher и настоящий async worker; результат каждого потребителя проверен по файлу",
  ],
  [
    "shared-storage-acceptance",
    "NFS: доступ и UID/GID",
    "cluster",
    "Чтение и запись с двух машин под UID/GID приложения; root не получает право записи",
  ],
  [
    "registry",
    "Registry и GitVerse",
    "delivery",
    "Отдельный сценарий: push с VM1 и pull/run того же digest на VM2",
  ],
  [
    "database-restore",
    "Логическое восстановление БД",
    "reliability",
    "Dump восстановлен в отдельную временную БД; схема, данные и очистка сверены",
  ],
]) {
  const data = JSON.parse(await readFile(`docs/course/evidence/${id}.json`, "utf8"));
  evidence.push({
    id,
    title,
    group,
    summary,
    data,
    path: `../course/evidence/${id}.json`,
    historical: true,
  });
}

const screenshots = [];
for (const [image, title, caption] of [
  [
    "../screenshots/home-redesign/first-screen-desktop.png",
    "Каталог проектов",
    "Продуктовый интерфейс исходного приложения. Сохранённый экран, отдельно от инфраструктурной приёмки 0.2.3.",
  ],
  [
    "../screenshots/project-redesign/first-screen-desktop.png",
    "Бриф и проект",
    "Карточка проекта и условия задачи. Сохранённый продуктовый экран исходного приложения.",
  ],
  [
    "../screenshots/proposal-redesign/proposal-desktop.png",
    "Предложение автора",
    "Подход, условия и материалы предложения. Сохранённый продуктовый экран.",
  ],
  [
    "../screenshots/workspace-redesign/workspace-desktop.png",
    "Рабочее пространство",
    "Версии результата, приватные материалы, отзывы и зафиксированные условия. Сохранённый продуктовый экран.",
  ],
  [
    "../course/screenshots/kubernetes-project.png",
    "MESH через Kubernetes HTTPS",
    "Ранее принятая одноузловая поставка k3d. Двухмашинная приёмка 0.2.3 хранится в протоколах выпуска.",
  ],
  [
    "../course/screenshots/grafana-dashboard.png",
    "Grafana: метрики и логи",
    "Ранее сохранённое наблюдение приложения; результаты двухмашинного контура приведены отдельно.",
  ],
  [
    "../course/screenshots/gitlab-success.png",
    "GitLab pipeline",
    "Исторический pipeline. Текущие GitHub и GitLab прогоны 0.2.3 доступны по ссылкам принятого выпуска.",
  ],
  [
    "../course/screenshots/docker-kvm-two-vm-running-2026-12-04.jpg",
    "Два KVM launcher",
    "Docker Desktop с двумя запущенными Ubuntu-гостями. Идентичности проверены по SSH и Kubernetes API.",
  ],
  [
    "../course/screenshots/docker-wsl-isolation-2026-12-03.png",
    "Изоляция сборочной Ubuntu",
    "Отдельный WSL-профиль CI. Rootless Docker проверяется по engine ID и data-root.",
  ],
  [
    "../course/screenshots/gitlab-registry-access-2026-12-03.jpg",
    "Доступ к приватному Registry",
    "Сохранённая настройка доступа. Значения токенов не входят в документацию.",
  ],
  [
    "../course/screenshots/two-vm-cpu-2026-12-04.jpg",
    "CPU обоих узлов",
    "Серии CPU с node labels VM1 и VM2. Сохранённое наблюдение двухмашинного стенда.",
  ],
  [
    "../course/screenshots/two-vm-memory-2026-12-04.jpg",
    "Память обоих узлов",
    "Память каждого Ubuntu-гостя, отдельно от физической памяти Windows.",
  ],
  [
    "../course/screenshots/two-vm-root-disk-2026-12-04.jpg",
    "Корневые диски Ubuntu",
    "Корневые файловые системы обеих ВМ; tmpfs и overlay исключены. Сохранённый снимок стенда.",
  ],
]) {
  await access(path.join("docs/engineering", image));
  screenshots.push({ path: image, title, caption });
}
const dataset = {
  handbook,
  evidence,
  screenshots,
  release,
  generated_at: new Date().toISOString(),
};
await writeFile(
  "docs/engineering/data.js",
  "window.MESH_DOCS = " + JSON.stringify(dataset, null, 2).replaceAll("<", "\\u003c") + ";\n",
);

const document = [
  "# MESH · Архитектура, поставка и эксплуатация",
  "",
  handbook.subtitle,
  "",
  `Подтверждённый выпуск: **${release.version}**, ревизия ${release.revision}.`,
  "",
  `[Интерактивное руководство](index.html) · [Runbook](../course/RUNBOOK.md) · [Протоколы](release-evidence.json) · [Релиз](${release.url})`,
  "",
  "![MESH Platform Engineering](assets/platform-overview.svg)",
  "",
];
for (const section of handbook.sections) {
  document.push(`## ${section.label}: ${section.title}`, "", section.lead, "");
  for (const block of section.blocks || []) {
    document.push(`### ${block.title}`, "", block.text, "");
  }
  if (section.table) {
    document.push(
      "| " + section.table.columns.join(" | ") + " |",
      "| " + section.table.columns.map(() => "---").join(" | ") + " |",
    );
    for (const row of section.table.rows) {
      document.push("| " + row.map((cell) => cell.replaceAll("|", "\\|")).join(" | ") + " |");
    }
    document.push("");
  }
  for (const decision of section.decisions || []) {
    document.push(
      `### ${decision.id}: ${decision.title}`,
      "",
      decision.decision,
      "",
      `**Основание.** ${decision.reason}`,
      "",
      `**Последствия.** ${decision.tradeoff}`,
      "",
    );
  }
  for (const command of section.commands || []) {
    document.push(
      `### ${command.title}`,
      "",
      "```powershell",
      command.code,
      "```",
      "",
      command.effect,
      "",
    );
  }
}
document.push("## Протоколы приёмки", "", "| Проверка | Ревизия | Источник |", "|---|---|---|");
for (const item of evidence) {
  document.push(
    `| ${item.title}${item.historical ? " · отдельный прогон" : ""} | ${item.data.revision?.slice(0, 12) || "в JSON"} | [Результат](${item.path}) |`,
  );
}
document.push(
  "",
  "Протоколы фиксируют конкретный прогон и не означают, что ресурсы запущены постоянно. Один control-plane, один PostgreSQL и один NFS server остаются точками отказа.",
  "",
  "## Галерея",
  "",
);
for (const item of screenshots) {
  document.push(`### ${item.title}`, "", `![${item.title}](${item.path})`, "", item.caption, "");
}
document.push("## Спецификации", "");
for (const reference of handbook.references || []) {
  assert.ok(reference.url.startsWith("https://"));
  document.push(`- [${reference.title}](${reference.url})`);
}
await writeFile("docs/engineering/SYSTEM.md", document.join("\n").trimEnd() + "\n");
console.log(
  JSON.stringify({
    sections: handbook.sections.length + 2,
    release: release.version,
    runtime_revision: release.revision,
    protocols: release.protocols,
    screenshots: screenshots.length,
    archive_sha256: release.sha256,
  }),
);
